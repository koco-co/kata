import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import {
  chmodSync,
  existsSync,
  lstatSync,
  mkdirSync,
  readFileSync,
  renameSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { dirname, relative, resolve, sep } from "node:path";
import { parse, stringify } from "yaml";
import { effectivePrivatePath, integrationsExamplePath } from "./config-paths.ts";
import { assertNoSymlinkPath } from "./features-layout.ts";
import { repoRoot as defaultRepoRoot } from "./workspace-locator.ts";

export type PluginConfigName = "github" | "lanhu" | "zentao" | "notify";

export interface GithubPluginConfig {
  api_base_url?: string;
  token?: string;
  default_repo?: string;
}

export interface LanhuPluginConfig {
  cookie?: string;
  username?: string;
  password?: string;
}

export interface ZentaoPluginConfig {
  base_url?: string;
  cookie?: string;
  username?: string;
  password?: string;
}

export interface NotifyPluginConfig {
  /** Global notification switch. Missing values retain the safe documented default (true). */
  enabled?: boolean;
  /** Explicit event allow-list. Missing or empty means no real notification is sent. */
  enabled_events?: string[];
  dingtalk?: {
    enabled?: boolean;
    webhook_url?: string;
    keyword?: string;
    sign_secret?: string;
  };
  feishu?: { enabled?: boolean; webhook_url?: string };
  wecom?: { enabled?: boolean; webhook_url?: string };
  smtp?: {
    enabled?: boolean;
    host?: string;
    port?: string | number;
    user?: string;
    password?: string;
    from?: string;
    to?: string;
    secure?: string | boolean;
  };
}

export interface PluginConfigSet {
  github: GithubPluginConfig;
  lanhu: LanhuPluginConfig;
  zentao: ZentaoPluginConfig;
  notify: NotifyPluginConfig;
}

/** Whether explicit `KATA_SECRET_*` environment variables are permitted to override private config. */
export function isSecretEnvEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
  const ci = env.CI?.trim().toLowerCase();
  return (
    Boolean(ci && ci !== "0" && ci !== "false") ||
    env.KATA_NO_INTERACTIVE === "1" ||
    env.KATA_ALLOW_ENV_SECRETS === "1"
  );
}

/** Read an explicit `KATA_SECRET_*` value when CI or non-interactive secret injection is active. */
export function readSecretEnv(
  key: string,
  env: NodeJS.ProcessEnv = process.env,
): string | undefined {
  if (!key.startsWith("KATA_SECRET_") || !isSecretEnvEnabled(env)) return undefined;
  const val = env[key]?.trim();
  return val ? val : undefined;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

export function pluginConfigPath(name: PluginConfigName, root: string = defaultRepoRoot()): string {
  return effectivePrivatePath(`integrations/${name}.yaml`, root);
}

export function pluginExamplePath(
  name: PluginConfigName,
  root: string = defaultRepoRoot(),
): string {
  return integrationsExamplePath(name, root);
}

function assertPluginPath(path: string, root: string): void {
  const resolvedRoot = resolve(root);
  const resolvedPath = resolve(path);
  if (resolvedPath === resolvedRoot || resolvedPath.startsWith(`${resolvedRoot}${sep}`)) {
    assertNoSymlinkPath(resolvedRoot, resolvedPath, "plugin config");
    return;
  }
  assertNoSymlinkPath(dirname(resolvedPath), resolvedPath, "shared plugin config");
}

function readYamlObject(path: string, root: string): Record<string, unknown> {
  assertPluginPath(path, root);
  if (!existsSync(path)) return {};
  const stat = lstatSync(path);
  if (stat.isSymbolicLink()) throw new Error(`${path} must not be a symbolic link`);
  let parsed: unknown;
  try {
    parsed = parse(readFileSync(path, "utf8"));
  } catch (error) {
    throw new Error(`${path} is invalid YAML: ${(error as Error).message}`);
  }
  return isRecord(parsed) ? parsed : {};
}

/** 从 YAML 未知标量窄化到 string（数字/布尔转字面量，与历史行为一致）。 */
function scalar(value: unknown): string | undefined {
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  return undefined;
}

function booleanValue(value: unknown, field: string): boolean | undefined {
  if (typeof value === "boolean") return value;
  if (typeof value === "string" && /^(?:true|false)$/i.test(value.trim())) {
    return value.trim().toLowerCase() === "true";
  }
  if (value !== undefined) {
    throw new Error(`notify 配置 ${field} 必须为 true/false`);
  }
  return undefined;
}

function stringArray(value: unknown): string[] | undefined {
  if (!Array.isArray(value) || !value.every((item) => typeof item === "string")) return undefined;
  return value.map((item) => item.trim()).filter(Boolean);
}

/** 已退役字段（旧命名 / 旧格式）；运行时与校验必须一致拒绝，迁移失败时 fail closed。 */
const RETIRED_NOTIFY_KEYS: Record<string, string[]> = {
  "": ["is_enable", "enable", "on"],
  dingtalk: ["is_enable", "enable", "on"],
  feishu: ["is_enable", "enable", "on"],
  wecom: ["is_enable", "enable", "on"],
  smtp: ["is_enable", "enable", "on", "pass"],
};

function assertNotifyConfigFresh(raw: Record<string, unknown>, path: string): void {
  const sections: Array<[string, unknown]> = [
    ["", raw],
    ...(["dingtalk", "feishu", "wecom", "smtp"] as const).flatMap((section) =>
      isRecord(raw[section]) ? [[section, raw[section]] as [string, unknown]] : [],
    ),
  ];
  for (const [section, value] of sections) {
    const retired = RETIRED_NOTIFY_KEYS[section];
    if (!retired) continue;
    const found = Object.keys(value as Record<string, unknown>).filter((key) =>
      retired.includes(key),
    );
    if (found.length > 0) {
      throw new Error(
        `${path}${section ? `:${section}` : ""} 包含已退役字段 ${found.join("、")}；` +
          "字段已统一更名为 enabled，请迁移后重试（通知发送已阻断）",
      );
    }
  }
}

function writeYamlAtomic(path: string, value: unknown, root: string): void {
  assertPluginPath(path, root);
  mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
  chmodSync(dirname(path), 0o700);
  const tmp = `${path}.${randomUUID()}.tmp`;
  try {
    writeFileSync(tmp, stringify(value), { encoding: "utf8", mode: 0o600, flag: "wx" });
    chmodSync(tmp, 0o600);
    renameSync(tmp, path);
    chmodSync(path, 0o600);
  } finally {
    if (existsSync(tmp)) unlinkSync(tmp);
  }
}

export function writePluginConfig(
  name: PluginConfigName,
  value: Record<string, unknown>,
  root: string = defaultRepoRoot(),
): string {
  const path = pluginConfigPath(name, root);
  writeYamlAtomic(path, value, root);
  return path;
}

export function updatePluginConfig(
  name: PluginConfigName,
  patch: Record<string, unknown>,
  root: string = defaultRepoRoot(),
): string {
  const path = pluginConfigPath(name, root);
  assertPluginPath(path, root);
  warnIfGitTracked(path, root);
  const current = readYamlObject(path, root);
  const merged: Record<string, unknown> = { ...current };
  for (const [key, value] of Object.entries(patch)) {
    if (isRecord(value) && isRecord(merged[key])) merged[key] = { ...merged[key], ...value };
    else merged[key] = value;
  }
  return writePluginConfig(name, merged, root);
}

/** config/private/integrations/*.yaml 是本机私密配置,应被 gitignore;意外被 git 跟踪时写入前提醒。 */
function warnIfGitTracked(path: string, root: string): void {
  try {
    const rel = relative(resolve(root), path);
    execFileSync("git", ["-C", resolve(root), "ls-files", "--error-unmatch", "--", rel], {
      stdio: "pipe",
    });
    process.stderr.write(`[plugin-config] 警告:${rel} 被 git 跟踪,私密配置不应入库\n`);
  } catch {
    // 未被跟踪或非 git 仓库:无需警告
  }
}

export function loadGithubConfig(
  root: string = defaultRepoRoot(),
  env: NodeJS.ProcessEnv = process.env,
): GithubPluginConfig {
  const raw = readYamlObject(pluginConfigPath("github", root), root);
  return {
    api_base_url: readSecretEnv("KATA_SECRET_GITHUB_API_BASE_URL", env) ?? scalar(raw.api_base_url),
    token: readSecretEnv("KATA_SECRET_GITHUB_TOKEN", env) ?? scalar(raw.token),
    default_repo: scalar(raw.default_repo),
  };
}

export function loadLanhuConfig(
  root: string = defaultRepoRoot(),
  env: NodeJS.ProcessEnv = process.env,
): LanhuPluginConfig {
  const raw = readYamlObject(pluginConfigPath("lanhu", root), root);
  return {
    cookie: readSecretEnv("KATA_SECRET_LANHU_COOKIE", env) ?? scalar(raw.cookie),
    username: readSecretEnv("KATA_SECRET_LANHU_USERNAME", env) ?? scalar(raw.username),
    password: readSecretEnv("KATA_SECRET_LANHU_PASSWORD", env) ?? scalar(raw.password),
  };
}

export function loadZentaoConfig(
  root: string = defaultRepoRoot(),
  env: NodeJS.ProcessEnv = process.env,
): ZentaoPluginConfig {
  const raw = readYamlObject(pluginConfigPath("zentao", root), root);
  return {
    base_url: readSecretEnv("KATA_SECRET_ZENTAO_BASE_URL", env) ?? scalar(raw.base_url),
    cookie: readSecretEnv("KATA_SECRET_ZENTAO_COOKIE", env) ?? scalar(raw.cookie),
    username: readSecretEnv("KATA_SECRET_ZENTAO_USERNAME", env) ?? scalar(raw.username),
    password: readSecretEnv("KATA_SECRET_ZENTAO_PASSWORD", env) ?? scalar(raw.password),
  };
}

export function loadNotifyConfig(
  root: string = defaultRepoRoot(),
  env: NodeJS.ProcessEnv = process.env,
): NotifyPluginConfig {
  const raw = readYamlObject(pluginConfigPath("notify", root), root);
  assertNotifyConfigFresh(raw, pluginConfigPath("notify", root));
  const dingtalk = isRecord(raw.dingtalk) ? raw.dingtalk : {};
  const feishu = isRecord(raw.feishu) ? raw.feishu : {};
  const wecom = isRecord(raw.wecom) ? raw.wecom : {};
  const smtp = isRecord(raw.smtp) ? raw.smtp : {};
  return {
    enabled: booleanValue(raw.enabled, "enabled") ?? true,
    enabled_events: stringArray(raw.enabled_events),
    dingtalk: {
      enabled: booleanValue(dingtalk.enabled, "dingtalk.enabled") ?? true,
      webhook_url:
        readSecretEnv("KATA_SECRET_NOTIFY_DINGTALK_WEBHOOK_URL", env) ??
        scalar(dingtalk.webhook_url),
      keyword: scalar(dingtalk.keyword),
      sign_secret:
        readSecretEnv("KATA_SECRET_NOTIFY_DINGTALK_SIGN_SECRET", env) ??
        scalar(dingtalk.sign_secret),
    },
    feishu: {
      enabled: booleanValue(feishu.enabled, "feishu.enabled") ?? true,
      webhook_url:
        readSecretEnv("KATA_SECRET_NOTIFY_FEISHU_WEBHOOK_URL", env) ?? scalar(feishu.webhook_url),
    },
    wecom: {
      enabled: booleanValue(wecom.enabled, "wecom.enabled") ?? true,
      webhook_url:
        readSecretEnv("KATA_SECRET_NOTIFY_WECOM_WEBHOOK_URL", env) ?? scalar(wecom.webhook_url),
    },
    smtp: {
      enabled: booleanValue(smtp.enabled, "smtp.enabled") ?? true,
      host: scalar(smtp.host),
      port: scalar(smtp.port),
      user: scalar(smtp.user),
      password: readSecretEnv("KATA_SECRET_NOTIFY_SMTP_PASSWORD", env) ?? scalar(smtp.password),
      from: scalar(smtp.from),
      to: scalar(smtp.to),
      secure: scalar(smtp.secure),
    },
  };
}

export function loadPluginConfigs(
  root: string = defaultRepoRoot(),
  env: NodeJS.ProcessEnv = process.env,
): PluginConfigSet {
  return {
    github: loadGithubConfig(root, env),
    lanhu: loadLanhuConfig(root, env),
    zentao: loadZentaoConfig(root, env),
    notify: loadNotifyConfig(root, env),
  };
}
