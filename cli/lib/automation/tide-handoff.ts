import { existsSync, mkdirSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { writeFileAtomic } from "../atomic-writer.ts";
import { parseCasesYaml } from "../cases/parse.ts";
import {
  assertFeatureNoSymlink,
  assertNoSymlinkPath,
  resolveFeatureEntry,
} from "../features-layout.ts";
import { locateProject } from "../workspace-locator.ts";

/** Versioned Kata -> Tide handoff manifest for downstream Python pytest API suite generation. */
export interface KataTideHandoffV1 {
  contract: "kata-tide-handoff.v1";
  generated_at: string;
  project_id: string;
  feature_id: string;
  requirement_id: string | null;
  case_ids: string[];
  target_env: string | null;
  har_paths: string[];
  openapi_path: string | null;
}

/** Options for exporting a `kata-tide-handoff.v1.json` manifest from a canonical feature. */
export interface ExportTideHandoffOptions {
  project: string;
  featurePath: string;
  harPaths?: string[];
  openapiPath?: string;
  targetEnv?: string;
  outputPath?: string;
  root?: string;
  now?: Date;
}

function findSingleCasesYaml(featureDir: string): string {
  const casesDir = join(featureDir, "cases");
  if (!existsSync(casesDir)) {
    throw new Error(`需求目录缺少 cases/: ${featureDir}`);
  }
  const yamls = readdirSync(casesDir)
    .filter((name) => name.endsWith(".yaml"))
    .sort();
  if (yamls.length !== 1) {
    throw new Error(`cases/ 下必须有且仅有一个 canonical YAML 文件: ${casesDir}`);
  }
  return join(casesDir, yamls[0] as string);
}

function normalizeArtifactInputPath(rawPath: string, label: string): string {
  const trimmed = rawPath.trim();
  if (!trimmed) throw new Error(`${label} 不能为空`);
  if (/^https?:\/\//i.test(trimmed)) {
    throw new Error(`${label} 必须为本机脱敏或待脱敏文件路径，禁止直接传入远程 URL`);
  }
  const abs = resolve(trimmed);
  if (!existsSync(abs)) {
    throw new Error(`${label} 文件不存在: ${abs}`);
  }
  assertNoSymlinkPath(dirname(abs), abs, label);
  return abs;
}

/** Build and optionally persist a sanitized `kata-tide-handoff.v1` descriptor. */
export function exportTideHandoff(options: ExportTideHandoffOptions): {
  handoff: KataTideHandoffV1;
  outputPath: string | null;
} {
  const paths = locateProject(options.project, options.root);
  const entry = resolveFeatureEntry(paths.featuresDir, options.featurePath);
  assertFeatureNoSymlink(entry.dir);

  const yamlPath = findSingleCasesYaml(entry.dir);
  const parsed = parseCasesYaml(readFileSync(yamlPath, "utf8"));
  const projectId =
    parsed.meta.project_id ?? options.project.replace(/([a-z0-9])([A-Z])/g, "$1-$2").toLowerCase();
  const featureId = parsed.meta.feature_id;
  if (!featureId) {
    throw new Error(`用例文件缺少 meta.feature_id，无法导出跨仓库关联契约: ${yamlPath}`);
  }

  const harPaths = (options.harPaths ?? []).map((item) => normalizeArtifactInputPath(item, "HAR"));
  const openapiPath = options.openapiPath
    ? normalizeArtifactInputPath(options.openapiPath, "OpenAPI")
    : null;

  const handoff: KataTideHandoffV1 = {
    contract: "kata-tide-handoff.v1",
    generated_at: (options.now ?? new Date()).toISOString(),
    project_id: projectId,
    feature_id: featureId,
    requirement_id: parsed.meta.requirement_id ?? null,
    case_ids: parsed.cases.map((item) => item.id),
    target_env: options.targetEnv?.trim() || parsed.meta.automation_env?.trim() || null,
    har_paths: harPaths,
    openapi_path: openapiPath,
  };

  if (!options.outputPath) {
    return { handoff, outputPath: null };
  }

  const absOut = resolve(options.outputPath);
  assertNoSymlinkPath(dirname(absOut), absOut, "Tide handoff 输出文件");
  mkdirSync(dirname(absOut), { recursive: true });
  writeFileAtomic(absOut, `${JSON.stringify(handoff, null, 2)}\n`);
  return { handoff, outputPath: absOut };
}
