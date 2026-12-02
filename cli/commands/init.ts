import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import type { Command } from "commander";
import { stringify } from "yaml";
import { writeFileAtomic } from "../lib/atomic-writer.ts";
import { outputJson } from "../lib/cli.ts";
import {
  diffProjectSkeleton,
  renderTemplate,
  SKELETON_SPEC,
  TEMPLATE_ROOT_REL,
  validateProjectName,
} from "../lib/create-project.ts";
import { assertNoSymlinkPath } from "../lib/features-layout.ts";
import { writeIndexFile } from "../lib/knowledge/index-data.ts";
import { todayIso } from "../lib/knowledge.ts";
import { computePrdDigest } from "../lib/prd.ts";
import { engineRoot } from "../lib/workspace-locator.ts";

/** Options for initializing a standalone Kata user workspace. */
export interface InitWorkspaceOptions {
  targetDir?: string;
  project?: string;
  rootName?: string;
  presets?: string[];
  demo?: boolean;
  dryRun?: boolean;
  force?: boolean;
}

/** Structured result returned after planning or executing `kata init`. */
export interface InitWorkspaceResult {
  applied: boolean;
  demo: boolean;
  target_dir: string;
  project: string;
  manifest_path: string;
  planned_files: string[];
  next_steps: string[];
}

const STANDALONE_GITIGNORE = `# Kata 派生与私密目录
config/private/
artifacts/
.repos/
workspace/**/cases/exports/
workspace/**/.cache/
.pytest_cache/
__pycache__/
`;

function buildDemoArtifacts(project: string, today: string): Record<string, string> {
  const projectId = project.replace(/([a-z0-9])([A-Z])/g, "$1-$2").toLowerCase();
  const featureRel = `workspace/${project}/features/v1.0.0/【1001】【用户认证】登录与会话管理`;
  const prdBody = `---
source: "markdown"
source_url: "local://demo/auth-login-session"
requirement_id: "1001"
evidence_digest: "sha256:0000000000000000000000000000000000000000000000000000000000001001"
---

# 登录与会话管理

## 背景与范围

提供通用 Web 工作台的账号密码登录与必填项前端阻断能力，供本地快速体验 Kata 从 PRD 到测试用例与 Python Playwright 自动化的完整闭环。

## 需求追踪矩阵

| ID | 类型 | 规则描述 |
| --- | --- | --- |
| FR-001 | 功能需求 | 登录页提供登录账号与登录密码输入框，提交通过后跳转至 \`/dashboard\` 工作台 |
| ER-001 | 异常规则 | 登录密码为空时前端直接阻断提交，不发起登录请求并提示「请输入登录密码」 |
| AC-001 | 验收标准 | 启用状态账号输入匹配密码点击登录后，路由进入 \`/dashboard\` 且顶部展示当前账号 |
| AC-002 | 验收标准 | 密码留空点击登录后停留在 \`/login\` 页面，密码框下方展示红字提示「请输入登录密码」 |
`;
  const prdDigest = computePrdDigest(prdBody);

  const testPointsBody = `---
prd_digest: "${prdDigest}"
---

# 测试点清单：登录与会话管理

| 测试点 ID | 场景描述 | 关联需求 ID |
| --- | --- | --- |
| TP-001 | 启用账号输入匹配密码登录并进入工作台保持会话 | FR-001, AC-001 |
| TP-002 | 登录密码为空直接提交时阻断请求并展示必填提示 | FR-001, ER-001, AC-002 |
`;
  const testPointsDigest = computePrdDigest(testPointsBody);

  const casesYaml = `meta:
  title: 登录与会话管理
  project_id: ${projectId}
  feature_id: auth-login-session
  requirement_id: "1001"
  case_module_id: ""
  source: "本地需求文档 #1001"
  test_points_digest: "${testPointsDigest}"
cases:
  - case_id: C0001
    title: 验证【用户认证】-【账号密码登录】输入已启用账号与匹配密码提交，进入工作台并保持登录会话
    source_ref: TP-001
    priority: P0
    precondition: |-
      1) 系统存在状态为「启用」的账号 UserA，登录密码已设为 ValidPass#2026
    steps:
      - action: 进入【用户认证 → 账号登录】页面
        expected: 进入成功
      - action: |-
          填写登录表单：
          登录账号：UserA
          登录密码：ValidPass#2026
        expected: 账号框展示「UserA」，密码框呈掩码状态且「登录」按钮可点击
      - action: 点击「登录」
        expected: 路由跳转至 \`/dashboard\`，顶部导航栏展示当前登录账号「UserA」
    tags:
      - 用户认证
      - 账号登录
  - case_id: C0002
    title: 验证【用户认证】-【账号密码登录】未填写密码直接提交，阻断请求并展示必填校验提示(登录密码为空)
    source_ref: TP-002
    priority: P1
    precondition: |-
      1) 系统存在状态为「启用」的账号 UserA
    steps:
      - action: 进入【用户认证 → 账号登录】页面
        expected: 进入成功
      - action: |-
          填写登录表单：
          登录账号：UserA
          登录密码：留空
        expected: 账号框展示「UserA」，密码框保持为空
      - action: 点击「登录」
        expected: 停留在 \`/login\` 页面且不发起登录接口请求，密码输入框下方展示红字提示「请输入登录密码」
    tags:
      - 用户认证
      - 账号登录
`;

  const overviewMd = `---
title: ${project} 业务概览
type: overview
tags:
  - demo
  - auth
status: verified
source: ${featureRel}/cases/登录与会话管理.yaml
updated: ${today}
---

# ${project} 业务概览

示例项目演示通用 Web 应用的账号登录与表单校验场景，可在无外部平台配置下直接运行 \`kata cases lint\`、\`kata cases build\` 与 \`kata knowledge lint\`。
`;

  const pytestSample = `from playwright.sync_api import Page, expect

from playwright_web_ui import automation_case


@automation_case(
    project_id="${projectId}",
    feature_id="auth-login-session",
    case_id="C0001",
)
def test_c0001_login_session(page: Page, base_url: str) -> None:
    page.goto(f"{base_url}/login")
    page.get_by_label("登录账号").fill("UserA")
    page.get_by_label("登录密码").fill("ValidPass#2026")
    expect(page.get_by_role("button", name="登录")).to_be_enabled()
    page.get_by_role("button", name="登录").click()
    expect(page).to_have_url(f"{base_url}/dashboard")
    expect(page.get_by_role("navigation")).to_contain_text("UserA")
`;

  return {
    [`${featureRel}/prd/prd.md`]: prdBody,
    [`${featureRel}/cases/test-points.md`]: testPointsBody,
    [`${featureRel}/cases/登录与会话管理.yaml`]: casesYaml,
    [`workspace/${project}/knowledge/overview.md`]: overviewMd,
    [`automation/playwright-web-ui/suites/${project}/tests/e2e/v1.0.0/auth-login-session/c0001_login_session_test.py`]:
      pytestSample,
  };
}

/** Plan or scaffold a standalone Kata workspace (`kata.yaml` + `workspace/<project>/`). */
export function runInitWorkspace(options: InitWorkspaceOptions = {}): InitWorkspaceResult {
  const demo = Boolean(options.demo);
  const dryRun = Boolean(options.dryRun);
  const force = Boolean(options.force);
  const project = options.project ?? (demo ? "demo" : "app");
  const nameCheck = validateProjectName(project);
  if (!nameCheck.valid) {
    throw new Error(`项目名称无效：${nameCheck.error}`);
  }

  const targetDir = resolve(options.targetDir ?? process.cwd());
  const manifestPath = join(targetDir, "kata.yaml");
  if (existsSync(manifestPath) && !force && !dryRun) {
    throw new Error(`当前目录已存在 kata.yaml (${manifestPath})；如需覆盖请传入 --force`);
  }

  const presets = (options.presets ?? []).filter((item) => item.trim().length > 0);
  const rootName = options.rootName?.trim() || (demo ? "示例项目" : project);
  const manifestDoc = {
    schema_version: 1,
    default_project: project,
    ...(presets.length > 0 ? { presets } : {}),
    projects: {
      [project]: {
        root_name: rootName,
      },
    },
  };

  const tplRoot = resolve(engineRoot(), TEMPLATE_ROOT_REL);
  const projectDir = join(targetDir, "workspace", project);
  const diff = diffProjectSkeleton(projectDir, tplRoot);
  if (diff.invalid_paths.length > 0) {
    throw new Error(`发现路径类型冲突，拒绝初始化：${diff.invalid_paths.join(", ")}`);
  }

  const today = todayIso();
  const fileMap = new Map<string, string>();
  fileMap.set("kata.yaml", stringify(manifestDoc));
  if (!existsSync(join(targetDir, ".gitignore"))) {
    fileMap.set(".gitignore", STANDALONE_GITIGNORE);
  }

  for (const rel of diff.missing_files) {
    const src = join(tplRoot, SKELETON_SPEC.template_files[rel]);
    const content = renderTemplate(readFileSync(src, "utf8"), { project, today });
    fileMap.set(`workspace/${project}/${rel}`, content);
  }

  if (demo) {
    for (const [relPath, content] of Object.entries(buildDemoArtifacts(project, today))) {
      if (force || !existsSync(join(targetDir, relPath))) {
        fileMap.set(relPath, content);
      }
    }
  }

  // features 目录在 demo 模式下已有真实需求，不应再落 .gitkeep（违反 repo-policy 非空目录禁令）
  const gitkeepRels = diff.missing_gitkeeps.filter((rel) => !(demo && rel === "features/.gitkeep"));
  for (const rel of gitkeepRels) {
    fileMap.set(`workspace/${project}/${rel}`, "");
  }

  const featureRef = `workspace/${project}/features/v1.0.0/【1001】【用户认证】登录与会话管理`;
  const nextSteps = demo
    ? [
        `kata cases lint --project ${project}`,
        `kata cases build --feature "${featureRef}" --format xmind`,
        `kata knowledge lint --project ${project}`,
      ]
    : [`kata project scan --project ${project}`, `kata cases lint --project ${project}`];

  const plannedFiles = [...fileMap.keys(), `workspace/${project}/knowledge/_index.md`].sort();
  if (dryRun) {
    return {
      applied: false,
      demo,
      target_dir: targetDir,
      project,
      manifest_path: manifestPath,
      planned_files: plannedFiles,
      next_steps: nextSteps,
    };
  }

  mkdirSync(targetDir, { recursive: true });
  assertNoSymlinkPath(targetDir, join(targetDir, "workspace"), "工作区根目录");
  mkdirSync(projectDir, { recursive: true });
  for (const rel of diff.missing_dirs) {
    mkdirSync(join(projectDir, rel), { recursive: true });
  }
  for (const [relPath, content] of fileMap.entries()) {
    const absPath = assertNoSymlinkPath(targetDir, join(targetDir, relPath), "初始化产物");
    writeFileAtomic(absPath, content);
  }
  writeIndexFile(project, targetDir);

  return {
    applied: true,
    demo,
    target_dir: targetDir,
    project,
    manifest_path: manifestPath,
    planned_files: plannedFiles.map((item) => relative(targetDir, join(targetDir, item))),
    next_steps: nextSteps,
  };
}

/** Register top-level `kata init` command for bootstrapping standalone workspaces. */
export function registerInit(program: Command): void {
  program
    .command("init")
    .description("在当前或指定目录初始化独立的 Kata 测试工作区（支持 --demo 零配置体验）")
    .argument("[dir]", "目标目录，默认为当前工作目录")
    .option("--project <name>", "初始项目标识（默认 app，--demo 模式默认 demo）")
    .option("--root-name <title>", "思维导图根节点显示名称")
    .option("--preset <name...>", "启用的领域规则预设（如 data-platform）")
    .option("--demo", "生成带完整 PRD、YAML 用例与 Python Playwright 示例的零配置体验项目", false)
    .option("--dry-run", "仅预览拟写入的文件清单，不落盘", false)
    .option("--force", "允许覆盖已存在的 kata.yaml 与示例文件", false)
    .option("--json", "以 JSON 格式输出结果", false)
    .action(
      (
        dir: string | undefined,
        opts: {
          project?: string;
          rootName?: string;
          preset?: string[];
          demo: boolean;
          dryRun: boolean;
          force: boolean;
          json: boolean;
        },
      ) => {
        const result = runInitWorkspace({
          targetDir: dir,
          project: opts.project,
          rootName: opts.rootName,
          presets: opts.preset,
          demo: opts.demo,
          dryRun: opts.dryRun,
          force: opts.force,
        });
        if (opts.json || opts.dryRun) {
          outputJson(result);
          return;
        }
        process.stdout.write(
          [
            `已初始化 Kata 工作区: ${result.target_dir} (项目: ${result.project})`,
            "",
            "下一步可执行:",
            ...result.next_steps.map((cmd, index) => `  ${index + 1}. ${cmd}`),
            "",
          ].join("\n"),
        );
      },
    );
}
