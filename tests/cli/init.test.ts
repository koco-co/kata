import { describe, expect, it } from "bun:test";
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { runInitWorkspace } from "../../cli/commands/init.ts";

const KATA_BIN = resolve(import.meta.dir, "../../cli/bin/kata.ts");

function runKata(cwd: string, args: string[]) {
  return spawnSync("bun", [KATA_BIN, ...args], {
    cwd,
    encoding: "utf8",
  });
}

describe("kata init", () => {
  it("previews planned files in --dry-run mode without writing to disk", () => {
    const dir = mkdtempSync(join(tmpdir(), "kata-init-dry-"));
    const result = runInitWorkspace({ targetDir: dir, project: "shop", dryRun: true });
    expect(result.applied).toBe(false);
    expect(result.project).toBe("shop");
    expect(result.planned_files).toContain("kata.yaml");
    expect(existsSync(join(dir, "kata.yaml"))).toBe(false);
    expect(existsSync(join(dir, "workspace"))).toBe(false);
  });

  it("scaffolds a standalone project workspace and blocks overwrite without --force", () => {
    const dir = mkdtempSync(join(tmpdir(), "kata-init-basic-"));
    const result = runInitWorkspace({
      targetDir: dir,
      project: "webapp",
      rootName: "电商前台",
      presets: ["data-platform"],
    });
    expect(result.applied).toBe(true);
    expect(existsSync(join(dir, "kata.yaml"))).toBe(true);
    expect(readFileSync(join(dir, "kata.yaml"), "utf8")).toContain("default_project: webapp");
    expect(readFileSync(join(dir, "kata.yaml"), "utf8")).toContain("data-platform");

    expect(() => runInitWorkspace({ targetDir: dir, project: "webapp" })).toThrow(/--force/);

    const scan = runKata(dir, ["project", "scan", "--project", "webapp"]);
    expect(scan.status).toBe(0);
    const parsed = JSON.parse(scan.stdout) as { skeleton_complete: boolean };
    expect(parsed.skeleton_complete).toBe(true);
  });

  it("bootstraps a zero-config --demo workspace that passes lint and XMind export out of the box", () => {
    const dir = mkdtempSync(join(tmpdir(), "kata-init-demo-"));
    const initRes = runKata(dir, ["init", "--demo"]);
    expect(initRes.status).toBe(0);
    expect(initRes.stdout).toContain("已初始化 Kata 工作区");

    const pytestSample = join(
      dir,
      "automation/playwright-web-ui/suites/demo/tests/e2e/v1.0.0/auth-login-session/c0001_login_session_test.py",
    );
    expect(existsSync(pytestSample)).toBe(true);
    expect(readFileSync(pytestSample, "utf8")).toContain("@automation_case(");

    const casesLint = runKata(dir, ["cases", "lint", "--project", "demo", "--exit-code"]);
    expect(casesLint.status).toBe(0);
    expect(casesLint.stdout).toContain("0 violation(s)");

    const knowledgeLint = runKata(dir, ["knowledge", "lint", "--project", "demo", "--exit-code"]);
    expect(knowledgeLint.status).toBe(0);

    const featureDir = "workspace/demo/features/v1.0.0/【1001】【用户认证】登录与会话管理";
    const buildRes = runKata(dir, ["cases", "build", "--feature", featureDir, "--format", "xmind"]);
    expect(buildRes.status).toBe(0);
    expect(existsSync(join(dir, featureDir, "cases", "exports", "登录与会话管理.xmind"))).toBe(
      true,
    );
  }, 30_000);
});
