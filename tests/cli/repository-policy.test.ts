import { describe, expect, it } from "bun:test";
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { parse } from "yaml";
import { commitSubjectsInRange } from "../../cli/commands/repo.ts";
import { validateCommitMessage } from "../../cli/lib/commit-message.ts";
import {
  checkRepositoryPolicy,
  trackedAndUntrackedPaths,
} from "../../cli/lib/repository-policy.ts";

const POLICY = String.raw`root:
  allowed_files: [package.json]
  allowed_directories: [artifacts, automation, cli, config, runtime, workspace]
forbidden_globs:
  - kata-automation-*.config.ts
  - kata-automation-config-*.ts
  - kata-automation-config-*.overrides.json
  - lib/**
  - "**/project.json"
  - runtime/cases/**
  - runtime/playwright/**
  - runtime/db/**
  - config/automation/**
  - playwright.config.*
  - runtime/automation/**
  - workspace/**/automation/**
  - workspace/*/_shared/automation/**
  - workspace/*/_shared/helpers/**
  - workspace/*/_shared/rules/**
  - workspace/*/_shared/pages/**
  - workspace/*/_shared/fixtures/**
  - workspace/*/_shared/runtime/**
artifacts:
  cases_yaml:
    route: workspace/<project>/features/<version>/<feature>/cases/<name>.yaml
    filename_pattern: '[^/]+\.yaml'
  case_import:
    route: workspace/<project>/features/<version>/<feature>/cases/imports/<name>.<ext>
    extensions: [csv, xlsx, md, xmind]
  case_export:
    route: workspace/<project>/features/<version>/<feature>/cases/exports/<name>.<ext>
    extensions: [csv, xlsx, md, xmind]
    tracked: false
  automation_case:
    route: automation/<executor>/suites/<project>/tests/e2e/<version>/<feature-id>/
    filename_pattern: 'c\d{4}_[a-z0-9]+(?:_[a-z0-9]+)*_test\.py'
  automation_sql_template:
    route: automation/<executor>/suites/<project>/resources/sql/
    filename_pattern: '[a-z0-9]+(?:-[a-z0-9]+)*\.sql'
  automation_run_temporary:
    route: artifacts/runs/<project-id>/<logical-run-id>/executions/<executor-id>/<execution-id>/attempts/<attempt-id>/scratch/
    tracked: false
dependencies:
  runtime_must_not_import: cli/
  forbidden_import_fragments:
    - runtime/cases/
    - runtime/playwright/
    - runtime/db/
    - _shared/helpers/
    - _shared/pages/
    - "@playwright/test"
    - allure-playwright
`;

function writePolicy(root: string): void {
  mkdirSync(join(root, "config", "policies"), { recursive: true });
  writeFileSync(join(root, "config", "policies", "repo-policy.yaml"), POLICY);
}

describe("repository policy", () => {
  it("keeps the deleted standalone contributor guide outside the root allow-list", () => {
    const repoRoot = resolve(import.meta.dir, "../..");
    const policy = parse(
      readFileSync(join(repoRoot, "config", "policies", "repo-policy.yaml"), "utf8"),
    ) as { root: { allowed_files: string[] } };

    expect(existsSync(join(repoRoot, "CONTRIBUTING.md"))).toBe(false);
    expect(policy.root.allowed_files).not.toContain("CONTRIBUTING.md");
  });

  it("reserves runtime automation code for registered executors", () => {
    const repoRoot = resolve(import.meta.dir, "../..");
    const policy = parse(
      readFileSync(join(repoRoot, "config", "policies", "repo-policy.yaml"), "utf8"),
    ) as { forbidden_globs: string[] };

    expect(policy.forbidden_globs).toContain("runtime/automation/**");
    expect(policy.forbidden_globs).not.toContain("runtime/automation/playwright/**");
  });

  it("enforces the first-party source line limit with explicit exclusions", () => {
    const root = mkdtempSync(join(tmpdir(), "kata-line-limit-"));
    try {
      mkdirSync(join(root, "config", "policies"), { recursive: true });
      mkdirSync(join(root, "cli", "vendor"), { recursive: true });
      writeFileSync(
        join(root, "config", "policies", "repo-policy.yaml"),
        `${POLICY}
source_code:
  max_lines: 5
  excluded_globs:
    - cli/vendor/**
    - cli/generated.ts
`,
      );
      writeFileSync(join(root, "package.json"), '{"name":"kata"}\n');
      writeFileSync(
        join(root, "cli", "big.ts"),
        `${Array.from({ length: 10 }, () => "// line").join("\n")}\n`,
      );
      writeFileSync(
        join(root, "cli", "big.py"),
        `${Array.from({ length: 10 }, () => "# line").join("\n")}\n`,
      );
      writeFileSync(join(root, "cli", "small.ts"), "// ok\n");
      writeFileSync(
        join(root, "cli", "generated.ts"),
        `${Array.from({ length: 10 }, () => "// line").join("\n")}\n`,
      );
      writeFileSync(
        join(root, "cli", "vendor", "lib.ts"),
        `${Array.from({ length: 10 }, () => "// line").join("\n")}\n`,
      );
      const paths = [
        "package.json",
        "cli/big.py",
        "cli/big.ts",
        "cli/small.ts",
        "cli/generated.ts",
        "cli/vendor/lib.ts",
      ];
      const violations = checkRepositoryPolicy(root, paths);
      const lineViolations = violations.filter((item) => item.reason.includes("超过上限"));
      expect(lineViolations.map((item) => item.path)).toEqual(["cli/big.py", "cli/big.ts"]);
      expect(lineViolations[0]?.reason).toContain("11 行超过上限 5");
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it("registers the root Python workspace and centralized automation artifacts", () => {
    const repoRoot = resolve(import.meta.dir, "../..");
    const policy = parse(
      readFileSync(join(repoRoot, "config", "policies", "repo-policy.yaml"), "utf8"),
    ) as { root: { allowed_files: string[]; allowed_directories: string[] } };

    expect(policy.root.allowed_files).toEqual(
      expect.arrayContaining([
        ".python-version",
        ".pre-commit-config.yaml",
        "pyproject.toml",
        "uv.lock",
      ]),
    );
    expect(policy.root.allowed_directories).toEqual(
      expect.arrayContaining(["automation", "artifacts"]),
    );

    const ignored = spawnSync(
      "git",
      ["check-ignore", "--no-index", "--quiet", "artifacts/runs/data-assets/run-01/status.json"],
      { cwd: repoRoot },
    );
    expect(ignored.status).toBe(0);
  });

  it("keeps business-case semantic repair rules in the shared agent authority without symlinks", () => {
    const repoRoot = resolve(import.meta.dir, "../..");
    const claudePath = join(repoRoot, "CLAUDE.md");
    const agentsPath = join(repoRoot, "AGENTS.md");
    expect(existsSync(claudePath)).toBe(true);
    expect(existsSync(agentsPath)).toBe(true);
    const claude = readFileSync(claudePath, "utf8");
    const agents = readFileSync(agentsPath, "utf8");
    expect(claude).toContain("[AGENTS.md](./AGENTS.md)");
    expect(agents).toContain("必须结合 PRD、测试点、产品页面和项目知识逐条进行模型语义级修复");
    expect(agents).toContain("禁止使用脚本、正则或批量文本替换机械改写业务用例");
    expect(agents).toContain("脚本只可用于只读扫描、统计、lint、build 和派生产物生成");
  });

  it("exposes the current-repository check through kata repo lint without a root script", () => {
    const repoRoot = resolve(import.meta.dir, "../..");
    expect(existsSync(join(repoRoot, "scripts", "check-repository-policy.ts"))).toBe(false);
    expect(checkRepositoryPolicy(repoRoot, ["runs/ad-hoc.ts"])).toEqual([
      {
        path: "runs/ad-hoc.ts",
        reason: '顶层目录 "runs" 不在允许清单中',
      },
    ]);

    const packageJson = JSON.parse(readFileSync(join(repoRoot, "package.json"), "utf8")) as {
      scripts: { check: string };
    };
    expect(packageJson.scripts.check).toBe(
      "bun cli/bin/kata.ts repo lint --exit-code && bun cli/bin/kata.ts config validate --tracked-only --exit-code && bun cli/bin/kata.ts config docs --check && bun run test:knowledge-lint && bun run test:cases-lint && biome check .",
    );

    const result = spawnSync(
      "bun",
      [join(repoRoot, "cli", "bin", "kata.ts"), "repo", "lint", "--help"],
      { cwd: repoRoot, encoding: "utf8" },
    );
    expect(result.status).toBe(0);
    expect(result.stdout).toContain("检查当前 Kata 仓库的目录、文件名与依赖边界");
    expect(result.stdout).toContain("--exit-code");
  });

  it("scans the current worktree instead of deleted entries left in the index", () => {
    const root = mkdtempSync(join(tmpdir(), "kata-policy-paths-"));
    execFileSync("git", ["init", "--quiet"], { cwd: root });
    writeFileSync(join(root, "deleted.ts"), "export {};\n");
    writeFileSync(join(root, "kept.ts"), "export {};\n");
    execFileSync("git", ["add", "deleted.ts", "kept.ts"], { cwd: root });
    rmSync(join(root, "deleted.ts"));
    writeFileSync(join(root, "untracked.ts"), "export {};\n");

    expect(trackedAndUntrackedPaths(root)).toEqual(["kept.ts", "untracked.ts"]);
  });

  it("rejects obsolete runtime, project metadata, shared paths and misplaced artifacts", () => {
    const root = mkdtempSync(join(tmpdir(), "kata-policy-"));
    writePolicy(root);
    const violations = checkRepositoryPolicy(root, [
      "package.json",
      "kata-automation-recheck.config.ts",
      "kata-automation-config-stale.ts",
      "kata-automation-config-stale.overrides.json",
      "lib/db/index.ts",
      "workspace/dataAssets/project.json",
      "runtime/cases/parse.ts",
      "runtime/playwright/index.ts",
      "runtime/db/index.ts",
      "runtime/automation/db/index.ts",
      "playwright.config.ts",
      "config/automation/playwright.yaml",
      "workspace/dataAssets/features/v1/a/automation/README.md",
      "workspace/dataAssets/_shared/helpers/index.ts",
      "workspace/dataAssets/_shared/rules/README.md",
      "workspace/dataAssets/_shared/pages/data-quality/page.ts",
      "workspace/dataAssets/features/v1/a/automation/scripts/probe.ts",
      "workspace/dataAssets/features/v1/a/cases/legacy.md",
      "workspace/dataAssets/features/v1/a/automation/tests/cases/C0001.spec.ts",
      "workspace/dataAssets/features/v1/a/automation/tests/sql/Bad_Name.sql",
    ]);
    const rejected = new Set(violations.map((item) => item.path));
    for (const path of [
      "kata-automation-recheck.config.ts",
      "kata-automation-config-stale.ts",
      "kata-automation-config-stale.overrides.json",
      "lib/db/index.ts",
      "workspace/dataAssets/project.json",
      "runtime/cases/parse.ts",
      "runtime/playwright/index.ts",
      "runtime/db/index.ts",
      "runtime/automation/db/index.ts",
      "playwright.config.ts",
      "config/automation/playwright.yaml",
      "workspace/dataAssets/features/v1/a/automation/README.md",
      "workspace/dataAssets/_shared/helpers/index.ts",
      "workspace/dataAssets/_shared/rules/README.md",
      "workspace/dataAssets/_shared/pages/data-quality/page.ts",
      "workspace/dataAssets/features/v1/a/automation/scripts/probe.ts",
      "workspace/dataAssets/features/v1/a/automation/tests/cases/C0001.spec.ts",
      "workspace/dataAssets/features/v1/a/automation/tests/sql/Bad_Name.sql",
      "workspace/dataAssets/features/v1/a/cases/legacy.md",
    ]) {
      expect(rejected.has(path), path).toBe(true);
    }
  });

  it("accepts the registered YAML, import, export and temporary run routes", () => {
    const root = mkdtempSync(join(tmpdir(), "kata-policy-"));
    writePolicy(root);
    expect(
      checkRepositoryPolicy(root, [
        "package.json",
        "cli/lib/cases/parse.ts",
        "workspace/dataAssets/features/v1/a/cases/a.yaml",
        "workspace/dataAssets/features/v1/a/cases/test-points.md",
        "workspace/dataAssets/features/v1/a/cases/imports/history.csv",
        "workspace/dataAssets/features/v1/a/cases/exports/a.xmind",
        "automation/playwright-web-ui/suites/data-assets/tests/e2e/v7.0.0/feature-a/c0001_create_rule_test.py",
        "automation/playwright-web-ui/suites/data-assets/resources/sql/base-tables.sql",
        "artifacts/runs/data-assets/20990101-0000-run-01/executions/playwright-web-ui/execution-001/attempts/001/scratch/probe.py",
      ]),
    ).toEqual([]);
  });

  it("keeps the temporary run policy aligned with the ignored feature run path", () => {
    const repoRoot = resolve(import.meta.dir, "../..");
    const policy = parse(
      readFileSync(join(repoRoot, "config", "policies", "repo-policy.yaml"), "utf8"),
    ) as {
      artifacts: { automation_run_temporary: { route: string; tracked: boolean } };
    };

    expect(policy.artifacts.automation_run_temporary).toEqual({
      route:
        "artifacts/runs/<project-id>/<logical-run-id>/executions/<executor-id>/<execution-id>/attempts/<attempt-id>/scratch/",
      tracked: false,
    });
    const ignored = spawnSync(
      "git",
      [
        "check-ignore",
        "--no-index",
        "--quiet",
        "artifacts/runs/data-assets/20990101-0000-run-01/executions/playwright-web-ui/execution-001/attempts/001/scratch/probe.py",
      ],
      { cwd: repoRoot },
    );
    expect(ignored.status).toBe(0);

    const rootReport = spawnSync(
      "git",
      ["check-ignore", "--no-index", "--quiet", "allure-report/index.html"],
      { cwd: repoRoot },
    );
    expect(rootReport.status).toBe(0);
  });

  it("keeps derived case exports ignored and untracked", () => {
    const repoRoot = resolve(import.meta.dir, "../..");
    const policy = parse(
      readFileSync(join(repoRoot, "config", "policies", "repo-policy.yaml"), "utf8"),
    ) as {
      artifacts: { case_export: { route: string; extensions: string[]; tracked: boolean } };
    };
    expect(policy.artifacts.case_export).toEqual({
      route: "workspace/<project>/features/<version>/<feature>/cases/exports/<name>.<ext>",
      extensions: ["csv", "xlsx", "md", "xmind"],
      tracked: false,
    });
    const ignored = spawnSync(
      "git",
      [
        "check-ignore",
        "--no-index",
        "--quiet",
        "workspace/dataAssets/features/v1/a/cases/exports/a.xmind",
      ],
      { cwd: repoRoot },
    );
    expect(ignored.status).toBe(0);
  });

  it("rejects .gitkeep files once their directory contains real content", () => {
    const root = mkdtempSync(join(tmpdir(), "kata-policy-"));
    writePolicy(root);

    expect(
      checkRepositoryPolicy(root, [
        "package.json",
        "workspace/dataAssets/features/.gitkeep",
        "workspace/dataAssets/features/v1/feature-a/cases/cases.yaml",
        "workspace/dataAssets/knowledge/terms/.gitkeep",
      ]),
    ).toEqual([
      {
        path: "workspace/dataAssets/features/.gitkeep",
        reason: ".gitkeep 仅用于保留空目录；目录已有内容时必须删除",
      },
    ]);
  });

  it("validates every commit subject in a range through commitSubjectsInRange", () => {
    const root = mkdtempSync(join(tmpdir(), "kata-commit-range-"));
    try {
      execFileSync("git", ["init", "-q", "-b", "main", root]);
      execFileSync("git", ["-C", root, "config", "user.name", "Kata Test"]);
      execFileSync("git", ["-C", root, "config", "user.email", "kata@example.invalid"]);
      writeFileSync(join(root, "package.json"), '{"name":"kata"}\n');
      execFileSync("git", ["-C", root, "add", "package.json"]);
      execFileSync("git", ["-C", root, "commit", "-q", "-m", "✨ feat: base"]);
      const base = execFileSync("git", ["-C", root, "rev-parse", "HEAD"], {
        encoding: "utf8",
      }).trim();
      execFileSync("git", ["-C", root, "commit", "-q", "--allow-empty", "-m", "🐛 fix: valid"]);
      execFileSync("git", ["-C", root, "commit", "-q", "--allow-empty", "-m", "bad subject"]);

      const subjects = commitSubjectsInRange(base, "HEAD", root);
      expect(subjects.map((entry) => entry.subject)).toEqual(["bad subject", "🐛 fix: valid"]);
      const reasons = subjects
        .map((entry) => validateCommitMessage(entry.subject))
        .filter((reason): reason is string => Boolean(reason));
      expect(reasons).toEqual(["提交消息必须使用 <emoji> <type>: <摘要> 格式"]);

      const filtered = commitSubjectsInRange(base, "HEAD~1", root);
      expect(filtered.map((entry) => entry.subject)).toEqual(["🐛 fix: valid"]);
      expect(filtered.every((entry) => validateCommitMessage(entry.subject) === undefined)).toBe(
        true,
      );
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});
