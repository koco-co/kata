#!/usr/bin/env bun
import { execFileSync } from "node:child_process";
import { existsSync, lstatSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, resolve } from "node:path";

const ROOT = resolve(import.meta.dir, "..");

const ANTIGRAVITY_ALLOWED_KEYS = new Set([
  "$schema",
  "name",
  "displayName",
  "version",
  "description",
  "author",
  "homepage",
  "repository",
  "keywords",
  "commands",
  "agents",
  "rules",
  "hooks",
  "mcpServers",
  "suggestedPrompts",
]);

/** Validate multi-host plugin manifests, version parity, skill discovery, and zero Git symlinks. */
export function validatePluginManifests(repoRoot: string = ROOT): string[] {
  const errors: string[] = [];

  const pkg = JSON.parse(readFileSync(join(repoRoot, "package.json"), "utf8")) as {
    name?: string;
    version?: string;
  };
  const expectedVersion = pkg.version ?? "";
  if (!/^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/.test(expectedVersion)) {
    errors.push(`package.json version 非法: "${expectedVersion}"`);
  }

  const antigravityPath = join(repoRoot, ".antigravity-plugin", "plugin.json");
  const claudePath = join(repoRoot, ".claude-plugin", "plugin.json");
  const codexPath = join(repoRoot, ".codex-plugin", "plugin.json");
  const agentsSkillsJsonPath = join(repoRoot, ".agents", "skills.json");

  for (const manifestPath of [antigravityPath, claudePath, codexPath, agentsSkillsJsonPath]) {
    if (!existsSync(manifestPath)) {
      errors.push(`缺少多宿主清单文件: ${manifestPath}`);
    }
  }
  if (errors.length > 0) return errors;

  const antigravity = JSON.parse(readFileSync(antigravityPath, "utf8")) as Record<string, unknown>;
  for (const key of Object.keys(antigravity)) {
    if (!ANTIGRAVITY_ALLOWED_KEYS.has(key)) {
      errors.push(`.antigravity-plugin/plugin.json 包含未受支持的顶层字段: ${key}`);
    }
  }
  if (antigravity.version !== expectedVersion) {
    errors.push(
      `.antigravity-plugin/plugin.json version (${String(antigravity.version)}) 与 package.json (${expectedVersion}) 不一致`,
    );
  }
  if (Array.isArray(antigravity.suggestedPrompts) && antigravity.suggestedPrompts.length > 3) {
    errors.push(".antigravity-plugin/plugin.json suggestedPrompts 最多允许 3 条");
  }

  const claude = JSON.parse(readFileSync(claudePath, "utf8")) as {
    version?: string;
    skills?: string;
  };
  if (claude.version !== expectedVersion) {
    errors.push(
      `.claude-plugin/plugin.json version (${String(claude.version)}) 与 package.json (${expectedVersion}) 不一致`,
    );
  }
  if (claude.skills !== "./skills/") {
    errors.push(`.claude-plugin/plugin.json skills 必须指向 "./skills/"`);
  }

  const codex = JSON.parse(readFileSync(codexPath, "utf8")) as {
    version?: string;
    skills?: string;
  };
  if (codex.version !== expectedVersion) {
    errors.push(
      `.codex-plugin/plugin.json version (${String(codex.version)}) 与 package.json (${expectedVersion}) 不一致`,
    );
  }
  if (codex.skills !== "./skills/") {
    errors.push(`.codex-plugin/plugin.json skills 必须指向 "./skills/"`);
  }

  const skillsIndex = JSON.parse(readFileSync(agentsSkillsJsonPath, "utf8")) as {
    entries?: Array<{ path?: string }>;
  };
  if (!skillsIndex.entries?.some((entry) => entry.path === "skills")) {
    errors.push(`.agents/skills.json 必须包含 {"path": "skills"} 条目`);
  }

  const skillsDir = join(repoRoot, "skills");
  if (!existsSync(skillsDir) || lstatSync(skillsDir).isSymbolicLink()) {
    errors.push("根目录 skills/ 必须为真实目录，禁止使用符号链接");
  } else {
    for (const dirName of readdirSync(skillsDir)) {
      const full = join(skillsDir, dirName);
      if (!statSync(full).isDirectory()) continue;
      if (!existsSync(join(full, "SKILL.md"))) {
        errors.push(`skills/${dirName} 缺少 SKILL.md`);
      }
    }
  }

  for (const doc of ["AGENTS.md", "CLAUDE.md"]) {
    const docPath = join(repoRoot, doc);
    if (!existsSync(docPath) || lstatSync(docPath).isSymbolicLink()) {
      errors.push(`${doc} 必须为真实文件，禁止使用 Git 符号链接`);
    }
  }

  try {
    const lsFiles = execFileSync("git", ["-C", repoRoot, "ls-files", "-s"], { encoding: "utf8" });
    const symlinks = lsFiles
      .split("\n")
      .filter((line) => line.startsWith("120000 "))
      .map((line) => line.split("\t")[1] ?? line);
    if (symlinks.length > 0) {
      errors.push(`仓库禁止跟踪 Git 符号链接 (120000): ${symlinks.join(", ")}`);
    }
  } catch {
    // 非 Git 临时目录跳过索引检查
  }

  return errors;
}

if (import.meta.main) {
  const problems = validatePluginManifests();
  if (problems.length > 0) {
    process.stderr.write(`${problems.join("\n")}\n`);
    process.exit(1);
  }
  process.stdout.write("[plugin-manifests] ok\n");
}
