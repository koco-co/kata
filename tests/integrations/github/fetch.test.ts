import { describe, expect, it } from "bun:test";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  GithubIntegrationError,
  parseGithubItemUrl,
  runGithubFetch,
} from "../../../cli/integrations/github/fetch.ts";
import {
  isSecretEnvEnabled,
  loadGithubConfig,
  loadZentaoConfig,
} from "../../../cli/lib/plugin-config.ts";

function fakeRepoRoot(): string {
  const root = mkdtempSync(join(tmpdir(), "kata-gh-test-"));
  mkdirSync(join(root, "workspace"), { recursive: true });
  writeFileSync(join(root, "package.json"), "{}");
  return root;
}

describe("parseGithubItemUrl", () => {
  it("extracts owner/repo, number, and kind for issues and pulls", () => {
    expect(parseGithubItemUrl("https://github.com/koco-co/kata/issues/42")).toEqual({
      repo: "koco-co/kata",
      number: 42,
      kind: "issue",
    });
    expect(parseGithubItemUrl("https://github.com/koco-co/tide/pull/108/files")).toEqual({
      repo: "koco-co/tide",
      number: 108,
      kind: "pull",
    });
  });

  it("rejects credentials in URLs or unsupported path segments", () => {
    expect(() => parseGithubItemUrl("https://user:pass@github.com/koco-co/kata/issues/1")).toThrow(
      GithubIntegrationError,
    );
    expect(() => parseGithubItemUrl("https://github.com/koco-co/kata/commits/1")).toThrow(
      GithubIntegrationError,
    );
  });
});

describe("KATA_SECRET_* CI secret gating", () => {
  it("ignores KATA_SECRET_* in interactive local mode unless CI or explicit opt-in is set", () => {
    const root = fakeRepoRoot();
    const localEnv: NodeJS.ProcessEnv = {
      KATA_SECRET_GITHUB_TOKEN: "ghp_should_not_apply",
      KATA_SECRET_ZENTAO_COOKIE: "zentaosid=ignored",
    };
    expect(isSecretEnvEnabled(localEnv)).toBe(false);
    expect(loadGithubConfig(root, localEnv).token).toBeUndefined();
    expect(loadZentaoConfig(root, localEnv).cookie).toBeUndefined();

    const ciEnv: NodeJS.ProcessEnv = {
      CI: "true",
      KATA_SECRET_GITHUB_TOKEN: "ghp_ci_token",
      KATA_SECRET_ZENTAO_BASE_URL: "https://zentao.internal",
      KATA_SECRET_ZENTAO_COOKIE: "zentaosid=ci_session",
    };
    expect(isSecretEnvEnabled(ciEnv)).toBe(true);
    expect(loadGithubConfig(root, ciEnv).token).toBe("ghp_ci_token");
    expect(loadZentaoConfig(root, ciEnv).base_url).toBe("https://zentao.internal");
    expect(loadZentaoConfig(root, ciEnv).cookie).toBe("zentaosid=ci_session");
  });
});

describe("runGithubFetch", () => {
  it("fetches a public issue without any token or private config", async () => {
    const root = fakeRepoRoot();
    let seenAuth: string | undefined;
    const result = await runGithubFetch({
      root,
      env: {},
      url: "https://github.com/koco-co/kata/issues/12",
      fetchFn: async (_url, init) => {
        const headers = (init?.headers ?? {}) as Record<string, string>;
        seenAuth = headers.Authorization;
        return new Response(
          JSON.stringify({
            number: 12,
            title: "Login button disabled when autofilled",
            state: "open",
            html_url: "https://github.com/koco-co/kata/issues/12?token=secret#frag",
            user: { login: "alice" },
            labels: [{ name: "bug" }, { name: "ui" }],
            body: "Steps to reproduce:\n1. Open `/login`",
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      },
    });

    expect(seenAuth).toBeUndefined();
    expect(result.repo).toBe("koco-co/kata");
    expect(result.number).toBe(12);
    expect(result.kind).toBe("issue");
    expect(result.url).toBe("https://github.com/koco-co/kata/issues/12");
    expect(result.author).toBe("alice");
    expect(result.labels).toEqual(["bug", "ui"]);
  });

  it("uses KATA_SECRET_GITHUB_TOKEN in CI, enriches PR branch refs, and writes json + markdown", async () => {
    const root = fakeRepoRoot();
    const outDir = join(root, "workspace", "tmp-gh");
    const authHeaders: Array<string | undefined> = [];

    const result = await runGithubFetch({
      root,
      env: { CI: "1", KATA_SECRET_GITHUB_TOKEN: "ghs_test_token" },
      repo: "koco-co/kata",
      number: 99,
      output: outDir,
      fetchFn: async (url, init) => {
        const headers = (init?.headers ?? {}) as Record<string, string>;
        authHeaders.push(headers.Authorization);
        if (url.endsWith("/pulls/99")) {
          return new Response(
            JSON.stringify({
              head: { ref: "fix/session-timeout" },
              base: { ref: "main" },
            }),
            { status: 200 },
          );
        }
        return new Response(
          JSON.stringify({
            number: 99,
            title: "Fix session renewal race",
            state: "closed",
            pull_request: { url: "https://api.github.com/repos/koco-co/kata/pulls/99" },
            html_url: "https://github.com/koco-co/kata/pull/99",
            user: { login: "bob" },
            labels: ["hotfix"],
            body: "Fixes race condition on token refresh.",
          }),
          { status: 200 },
        );
      },
    });

    expect(authHeaders).toEqual(["Bearer ghs_test_token", "Bearer ghs_test_token"]);
    expect(result.kind).toBe("pull");
    expect(result.head_ref).toBe("fix/session-timeout");
    expect(result.base_ref).toBe("main");
    expect(result.json_path && existsSync(result.json_path)).toBe(true);
    expect(result.markdown_path && existsSync(result.markdown_path)).toBe(true);
    const md = readFileSync(result.markdown_path as string, "utf8");
    expect(md).toContain("fix/session-timeout -> main");
    expect(md).not.toContain("ghs_test_token");
  });
});
