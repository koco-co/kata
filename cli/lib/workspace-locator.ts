import { existsSync, lstatSync, readdirSync, readFileSync, realpathSync } from "node:fs";
import { dirname, join, resolve, sep } from "node:path";
import { parse } from "yaml";
import type { ProjectPaths } from "./types.ts";

const ENGINE_ROOT = resolve(import.meta.dir, "../..");

export interface WorkspaceManifestProject {
  root_name?: string;
  zentao_module_id?: string;
  presets?: string[];
}

export interface WorkspaceManifest {
  schema_version?: number;
  default_project?: string;
  presets?: string[];
  projects?: Record<string, WorkspaceManifestProject>;
}

function isDirectory(path: string): boolean {
  try {
    const stat = lstatSync(path);
    return stat.isDirectory() && !stat.isSymbolicLink();
  } catch {
    return false;
  }
}

/** Reject project names that are empty or could escape workspace/ ("..", separators). */
export function validateProjectName(project: string): void {
  if (!project || project === "." || project === ".." || /[/\\]/.test(project)) {
    throw new Error(`kata: 非法项目名 "${project}"`);
  }
}

function isRepoRoot(dir: string): boolean {
  if (existsSync(join(dir, "kata.yaml")) && isDirectory(join(dir, "workspace"))) {
    return true;
  }
  return isDirectory(join(dir, "workspace")) && existsSync(join(dir, "package.json"));
}

/** Walk up from startDir to find an independent user workspace initialized via `kata init` (`kata.yaml`). */
export function findStandaloneWorkspaceDir(startDir: string = process.cwd()): string | undefined {
  let dir = resolve(startDir);
  for (;;) {
    if (!dir.split(sep).includes(".repos") && existsSync(join(dir, "kata.yaml"))) {
      return dir;
    }
    const parent = resolve(dir, "..");
    if (parent === dir) return undefined;
    dir = parent;
  }
}

function findRepoRoot(startDir: string): string | undefined {
  let dir = resolve(startDir);
  for (;;) {
    if (isRepoRoot(dir) && !dir.split(sep).includes(".repos")) return dir;
    const parent = resolve(dir, "..");
    if (parent === dir) return undefined;
    dir = parent;
  }
}

/** Return the Kata engine installation root (used for built-in policies, templates, and executors). */
export function engineRoot(): string {
  return ENGINE_ROOT;
}

/** Locate the active workspace directory (`KATA_WORKSPACE_ROOT`, standalone `kata.yaml`, or `<root>/workspace`). */
export function workspaceRoot(root?: string): string {
  if (process.env.KATA_WORKSPACE_ROOT) return process.env.KATA_WORKSPACE_ROOT;
  if (root !== undefined && resolve(root) !== ENGINE_ROOT) {
    return join(root, "workspace");
  }
  const standalone = findStandaloneWorkspaceDir();
  if (standalone) return join(standalone, "workspace");
  return join(root ?? locateProjectRoot(), "workspace");
}

/** Load optional `kata.yaml` from the active workspace host directory. */
export function loadWorkspaceManifest(root?: string): WorkspaceManifest | undefined {
  const hostDir = dirname(workspaceRoot(root));
  const manifestPath = join(hostDir, "kata.yaml");
  if (!existsSync(manifestPath)) return undefined;
  const raw = parse(readFileSync(manifestPath, "utf8"));
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return undefined;
  return raw as WorkspaceManifest;
}

/** Resolve enabled lint presets (such as `"data-platform"`) for one project. */
export function resolveProjectPresets(project: string, root?: string): string[] {
  const manifest = loadWorkspaceManifest(root);
  if (!manifest) return [];
  const merged = new Set<string>([
    ...(Array.isArray(manifest.presets)
      ? manifest.presets.filter((p) => typeof p === "string")
      : []),
    ...(Array.isArray(manifest.projects?.[project]?.presets)
      ? (manifest.projects?.[project]?.presets?.filter((p) => typeof p === "string") ?? [])
      : []),
  ]);
  return [...merged];
}

/** Locate the repo root by walking up from cwd, then fall back to the linked script or engine root. */
export function locateProjectRoot(fromDir: string = process.cwd()): string {
  return locateProjectRootWithCandidates(fromDir, process.argv[1]);
}

export function locateProjectRootWithCandidates(
  fromDir: string,
  entryPath: string | undefined,
): string {
  const fromCwd = findRepoRoot(fromDir);
  if (fromCwd) return fromCwd;
  if (entryPath) {
    try {
      const resolvedEntry = realpathSync(entryPath);
      const fromEntry = findRepoRoot(dirname(resolvedEntry));
      if (fromEntry) return fromEntry;
    } catch {
      // 入口脚本不可解析时保留回退行为。
    }
  }
  throw new Error("kata: 未找到仓库根(缺 workspace/ 与 package.json)");
}

/** Return canonical paths for a workspace project; throws if the project dir is absent. */
export function locateProject(project: string, root?: string): ProjectPaths {
  validateProjectName(project);
  const r = root ?? findStandaloneWorkspaceDir() ?? locateProjectRoot();
  const projectDir = join(workspaceRoot(root), project);
  if (!isDirectory(projectDir)) throw new Error(`kata: 未知项目 ${project}(${projectDir} 不存在)`);
  return {
    root: r,
    projectDir,
    featuresDir: join(projectDir, "features"),
    knowledgeDir: join(projectDir, "knowledge"),
    sharedDir: join(projectDir, "_shared"),
    analysesDir: join(projectDir, "analyses"),
    cacheDir: join(projectDir, ".cache"),
  };
}

/** List canonical workspace project directories for project-wide read-only checks. */
export function listWorkspaceProjects(root?: string): string[] {
  const dir = workspaceRoot(root);
  if (!isDirectory(dir)) return [];
  return readdirSync(dir)
    .filter((name) => isDirectory(join(dir, name)))
    .sort((left, right) => left.localeCompare(right));
}

/** Alias of locateProjectRoot for call sites that read more naturally as "repo root". */
export const repoRoot = locateProjectRoot;
