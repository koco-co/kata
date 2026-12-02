import { mkdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { writeFileAtomic } from "../../lib/atomic-writer.ts";
import { assertNoSymlinkPath } from "../../lib/features-layout.ts";
import { loadGithubConfig } from "../../lib/plugin-config.ts";
import { repoRoot } from "../../lib/workspace-locator.ts";

/** Fetch implementation signature (injectable for deterministic offline tests). */
export type GithubFetchFn = (url: string, init?: RequestInit) => Promise<Response>;

/** Parsed GitHub Issue or Pull Request target coordinates. */
export interface GithubTargetRef {
  repo: string;
  number: number;
  kind: "issue" | "pull";
}

/** Sanitized GitHub Issue or Pull Request payload returned by `runGithubFetch`. */
export interface GithubFetchOutput {
  repo: string;
  number: number;
  kind: "issue" | "pull";
  title: string;
  state: string;
  url: string;
  author: string | null;
  labels: string[];
  body: string;
  head_ref: string | null;
  base_ref: string | null;
  json_path?: string;
  markdown_path?: string;
}

/** Options accepted by `runGithubFetch`. */
export interface GithubFetchOptions {
  url?: string;
  repo?: string;
  number?: number;
  output?: string;
  root?: string;
  env?: NodeJS.ProcessEnv;
  fetchFn?: GithubFetchFn;
}

/** Typed error surfaced by the GitHub Issues / PR integration. */
export class GithubIntegrationError extends Error {
  readonly exitCode = 1;

  constructor(
    readonly code: string,
    message: string,
  ) {
    super(`${code}: ${message}`);
    this.name = "GithubIntegrationError";
  }
}

const REPO_RE = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;

/** Extract `owner/repo`, item number, and `issue | pull` kind from a GitHub web URL. */
export function parseGithubItemUrl(rawUrl: string): GithubTargetRef {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    throw new GithubIntegrationError("INVALID_GITHUB_URL", `无法解析 GitHub URL: ${rawUrl}`);
  }
  if (!["http:", "https:"].includes(parsed.protocol) || parsed.username || parsed.password) {
    throw new GithubIntegrationError(
      "INVALID_GITHUB_URL",
      "GitHub URL 必须为不携带账号密码的 HTTP(S) 链接",
    );
  }
  const segments = parsed.pathname.split("/").filter(Boolean);
  if (segments.length < 4) {
    throw new GithubIntegrationError(
      "INVALID_GITHUB_URL",
      "预期 URL 格式: https://github.com/<owner>/<repo>/issues/<n> 或 /pull/<n>",
    );
  }
  const [owner, repo, typeSeg, numberSeg] = segments;
  if (!REPO_RE.test(`${owner}/${repo}`) || !/^\d+$/.test(numberSeg)) {
    throw new GithubIntegrationError(
      "INVALID_GITHUB_URL",
      "无法从 GitHub URL 提取有效的仓库名或编号",
    );
  }
  if (typeSeg !== "issues" && typeSeg !== "pull") {
    throw new GithubIntegrationError(
      "INVALID_GITHUB_URL",
      `仅支持 issues 或 pull 链接，当前路径段为 "${typeSeg}"`,
    );
  }
  return {
    repo: `${owner}/${repo}`,
    number: Number.parseInt(numberSeg, 10),
    kind: typeSeg === "pull" ? "pull" : "issue",
  };
}

function normalizeApiBaseUrl(raw?: string): string {
  const candidate = raw?.trim() || "https://api.github.com";
  let parsed: URL;
  try {
    parsed = new URL(candidate);
  } catch {
    throw new GithubIntegrationError(
      "INVALID_API_BASE_URL",
      `无效的 GitHub API 地址: ${candidate}`,
    );
  }
  if (!["http:", "https:"].includes(parsed.protocol) || parsed.username || parsed.password) {
    throw new GithubIntegrationError(
      "INVALID_API_BASE_URL",
      "api_base_url 必须为不携带凭据的 HTTP(S) 地址",
    );
  }
  return candidate.replace(/\/+$/, "");
}

function sanitizeHtmlUrl(raw: unknown, fallback: string): string {
  if (typeof raw !== "string" || !raw.trim()) return fallback;
  try {
    const parsed = new URL(raw);
    if (!["http:", "https:"].includes(parsed.protocol)) return fallback;
    parsed.username = "";
    parsed.password = "";
    parsed.search = "";
    parsed.hash = "";
    return parsed.toString();
  } catch {
    return fallback;
  }
}

function renderMarkdownSummary(item: GithubFetchOutput): string {
  const lines = [
    `# [${item.repo}#${item.number}] ${item.title}`,
    "",
    `- 类型: ${item.kind === "pull" ? "Pull Request" : "Issue"}`,
    `- 状态: ${item.state}`,
    `- 链接: ${item.url}`,
    ...(item.author ? [`- 作者: ${item.author}`] : []),
    ...(item.labels.length > 0 ? [`- 标签: ${item.labels.join(", ")}`] : []),
    ...(item.head_ref && item.base_ref ? [`- 分支: ${item.head_ref} -> ${item.base_ref}`] : []),
    "",
    "## 正文",
    "",
    item.body || "（无正文）",
    "",
  ];
  return lines.join("\n");
}

function assertSafeOutputDir(rawOutput: string): string {
  const abs = resolve(rawOutput);
  let anchor = abs;
  while (dirname(anchor) !== anchor && !anchor.endsWith("workspace")) {
    anchor = dirname(anchor);
  }
  assertNoSymlinkPath(dirname(abs), abs, "GitHub 抓取输出目录");
  return abs;
}

/** Fetch a GitHub Issue or Pull Request (token-optional for public repos) and optionally persist evidence. */
export async function runGithubFetch(options: GithubFetchOptions): Promise<GithubFetchOutput> {
  const root = options.root ?? repoRoot();
  const cfg = loadGithubConfig(root, options.env);

  let target: GithubTargetRef;
  if (options.url) {
    target = parseGithubItemUrl(options.url);
  } else {
    const repo = (options.repo ?? cfg.default_repo ?? "").trim();
    if (!repo || !REPO_RE.test(repo)) {
      throw new GithubIntegrationError(
        "REPO_REQUIRED",
        "必须提供合法的 --repo <owner/repo>（或在 github.yaml 配置 default_repo）或 --url",
      );
    }
    if (options.number === undefined || !Number.isInteger(options.number) || options.number <= 0) {
      throw new GithubIntegrationError("NUMBER_REQUIRED", "必须提供正整数编号（--issue / --pr）");
    }
    target = { repo, number: options.number, kind: "issue" };
  }

  const apiBase = normalizeApiBaseUrl(cfg.api_base_url);
  const endpoint = `${apiBase}/repos/${target.repo}/issues/${target.number}`;
  const headers: Record<string, string> = {
    Accept: "application/vnd.github+json",
    "User-Agent": "kata-qa-cli",
  };
  if (cfg.token) {
    headers.Authorization = `Bearer ${cfg.token}`;
  }

  const fetchImpl = options.fetchFn ?? fetch;
  let res: Response;
  try {
    res = await fetchImpl(endpoint, { headers });
  } catch (error) {
    throw new GithubIntegrationError(
      "NETWORK_ERROR",
      `请求 GitHub API 失败: ${(error as Error).message}`,
    );
  }

  if (res.status === 404) {
    throw new GithubIntegrationError(
      "GITHUB_NOT_FOUND",
      `未找到 ${target.repo}#${target.number}（若为私有仓库，请配置 github.yaml token 或 KATA_SECRET_GITHUB_TOKEN）`,
    );
  }
  if (res.status === 401 || res.status === 403) {
    throw new GithubIntegrationError(
      "GITHUB_AUTH_FAILED",
      `GitHub API 返回 HTTP ${res.status}；请检查 token 权限或速率限制`,
    );
  }
  if (!res.ok) {
    throw new GithubIntegrationError(
      "GITHUB_API_ERROR",
      `GitHub API 返回异常状态 HTTP ${res.status}`,
    );
  }

  const raw = (await res.json()) as Record<string, unknown>;
  const isPull = Boolean(raw.pull_request) || target.kind === "pull";
  let headRef: string | null = null;
  let baseRef: string | null = null;

  if (isPull) {
    try {
      const prRes = await fetchImpl(`${apiBase}/repos/${target.repo}/pulls/${target.number}`, {
        headers,
      });
      if (prRes.ok) {
        const prData = (await prRes.json()) as {
          head?: { ref?: unknown };
          base?: { ref?: unknown };
        };
        if (typeof prData.head?.ref === "string") headRef = prData.head.ref;
        if (typeof prData.base?.ref === "string") baseRef = prData.base.ref;
      }
    } catch {
      // PR 分支信息为增强补充项，列表接口已拿到主体内容时不因二次请求阻断。
    }
  }

  const fallbackUrl = `https://github.com/${target.repo}/${isPull ? "pull" : "issues"}/${target.number}`;
  const userObj = raw.user && typeof raw.user === "object" ? (raw.user as { login?: unknown }) : {};
  const rawLabels = Array.isArray(raw.labels) ? raw.labels : [];
  const labels = rawLabels
    .map((entry) =>
      typeof entry === "string"
        ? entry
        : entry &&
            typeof entry === "object" &&
            typeof (entry as { name?: unknown }).name === "string"
          ? ((entry as { name: string }).name ?? "")
          : "",
    )
    .filter(Boolean);

  const result: GithubFetchOutput = {
    repo: target.repo,
    number: target.number,
    kind: isPull ? "pull" : "issue",
    title: typeof raw.title === "string" ? raw.title : "",
    state: typeof raw.state === "string" ? raw.state : "open",
    url: sanitizeHtmlUrl(raw.html_url, fallbackUrl),
    author: typeof userObj.login === "string" ? userObj.login : null,
    labels,
    body: typeof raw.body === "string" ? raw.body : "",
    head_ref: headRef,
    base_ref: baseRef,
  };

  if (options.output) {
    const outDir = assertSafeOutputDir(options.output);
    mkdirSync(outDir, { recursive: true });
    const prefix = `${result.kind}-${result.number}`;
    const jsonPath = join(outDir, `${prefix}.json`);
    const mdPath = join(outDir, `${prefix}.md`);
    result.json_path = jsonPath;
    result.markdown_path = mdPath;
    writeFileAtomic(jsonPath, `${JSON.stringify(result, null, 2)}\n`);
    writeFileAtomic(mdPath, renderMarkdownSummary(result));
  }

  return result;
}
