import { describe, expect, it } from "bun:test";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { exportTideHandoff } from "../../cli/lib/automation/tide-handoff.ts";

function setupWorkspaceFixture() {
  const root = mkdtempSync(join(tmpdir(), "kata-tide-handoff-"));
  const featureRel = "v1.0.0/【1001】【用户认证】登录与会话管理";
  const casesDir = join(root, "workspace", "demo", "features", featureRel, "cases");
  mkdirSync(casesDir, { recursive: true });
  writeFileSync(join(root, "kata.yaml"), "schema_version: 1\ndefault_project: demo\n");
  writeFileSync(
    join(casesDir, "登录与会话管理.yaml"),
    `meta:
  title: 登录与会话管理
  project_id: demo
  feature_id: auth-login-session
  requirement_id: "1001"
  case_module_id: ""
  automation_env: staging-api
cases:
  - case_id: C0001
    title: 验证【用户认证】-【登录】提交凭证，返回令牌
    priority: P0
    steps:
      - action: 进入【用户认证 → 登录】页面
        expected: 进入成功
  - case_id: C0002
    title: 验证【用户认证】-【登录】密码错误，返回提示(密码错误)
    priority: P1
    steps:
      - action: 进入【用户认证 → 登录】页面
        expected: 进入成功
`,
  );
  const harFile = join(root, "login.sanitized.har");
  const openapiFile = join(root, "openapi.yaml");
  writeFileSync(harFile, '{"log":{"entries":[]}}\n');
  writeFileSync(openapiFile, "openapi: 3.1.0\n");
  return { root, featureRel, harFile, openapiFile };
}

describe("exportTideHandoff", () => {
  it("exports a sanitized kata-tide-handoff.v1 manifest and persists it when outputPath is given", () => {
    const { root, featureRel, harFile, openapiFile } = setupWorkspaceFixture();
    const outFile = join(root, "artifacts", "kata-tide-handoff.v1.json");
    const { handoff, outputPath } = exportTideHandoff({
      root,
      project: "demo",
      featurePath: featureRel,
      harPaths: [harFile],
      openapiPath: openapiFile,
      outputPath: outFile,
      now: new Date("2026-12-02T00:00:00.000Z"),
    });

    expect(outputPath).toBe(outFile);
    expect(existsSync(outFile)).toBe(true);
    expect(handoff).toEqual({
      contract: "kata-tide-handoff.v1",
      generated_at: "2026-12-02T00:00:00.000Z",
      project_id: "demo",
      feature_id: "auth-login-session",
      requirement_id: "1001",
      case_ids: ["C0001", "C0002"],
      target_env: "staging-api",
      har_paths: [harFile],
      openapi_path: openapiFile,
    });
    expect(JSON.parse(readFileSync(outFile, "utf8"))).toEqual(handoff);
  });

  it("rejects remote URLs or missing local files in HAR / OpenAPI inputs", () => {
    const { root, featureRel } = setupWorkspaceFixture();
    expect(() =>
      exportTideHandoff({
        root,
        project: "demo",
        featurePath: featureRel,
        harPaths: ["https://example.com/raw.har"],
      }),
    ).toThrow(/禁止直接传入远程 URL/);

    expect(() =>
      exportTideHandoff({
        root,
        project: "demo",
        featurePath: featureRel,
        openapiPath: join(root, "missing-openapi.yaml"),
      }),
    ).toThrow(/文件不存在/);
  });
});
