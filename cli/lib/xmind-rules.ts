import { existsSync, readFileSync } from "node:fs";
import { parse } from "yaml";
import { xmindMappingPath } from "./config-paths.ts";
import {
  loadWorkspaceManifest,
  locateProjectRoot,
  validateProjectName,
} from "./workspace-locator.ts";

export interface XmindProjectConfig {
  root_name: string;
  zentao_module_id?: string;
}

interface XmindProjectsFile {
  projects?: Record<string, unknown>;
}

function projectsPath(root: string): string {
  return xmindMappingPath(root);
}

function validateProjectConfig(project: string, value: unknown): XmindProjectConfig {
  if (!value || typeof value !== "object") {
    throw new Error(`XMind 项目 ${project} 配置必须是对象`);
  }
  const config = value as Record<string, unknown>;
  if (typeof config.root_name !== "string" || !config.root_name.trim()) {
    throw new Error(`XMind 项目 ${project} 缺少 root_name`);
  }
  const rawModuleId = config.zentao_module_id;
  if (rawModuleId === undefined || rawModuleId === null || rawModuleId === "") {
    return { root_name: config.root_name.trim() };
  }
  const moduleId = typeof rawModuleId === "number" ? String(rawModuleId) : rawModuleId;
  if (typeof moduleId !== "string" || !/^\d+$/.test(moduleId)) {
    throw new Error(`XMind 项目 ${project} 的 zentao_module_id 必须是数字字符串`);
  }
  return { root_name: config.root_name.trim(), zentao_module_id: moduleId };
}

/** Load and validate the XMind mapping contract file (every declared project must be well-formed). */
export function loadXmindMappingFile(root: string = locateProjectRoot()): XmindProjectsFile {
  const path = projectsPath(root);
  if (!existsSync(path)) throw new Error(`XMind 项目映射不存在: ${path}`);
  const parsed = (parse(readFileSync(path, "utf8")) ?? {}) as XmindProjectsFile;
  if (!parsed.projects || typeof parsed.projects !== "object") {
    throw new Error(`XMind 项目映射无效: ${path}`);
  }
  for (const [project, value] of Object.entries(parsed.projects)) {
    validateProjectConfig(project, value);
  }
  return parsed;
}

/**
 * Load one project's XMind root display configuration.
 * Checks standalone `kata.yaml` first, then `config/policies/xmind-mapping.yaml`,
 * and falls back to `{ root_name: project }` when ZenTao integration is not configured.
 */
export function loadXmindProjectConfig(project: string, root?: string): XmindProjectConfig {
  validateProjectName(project);
  const manifestProject = loadWorkspaceManifest(root)?.projects?.[project];
  if (manifestProject) {
    return validateProjectConfig(project, {
      root_name: manifestProject.root_name ?? project,
      ...(manifestProject.zentao_module_id !== undefined
        ? { zentao_module_id: manifestProject.zentao_module_id }
        : {}),
    });
  }
  const resolvedRoot = root ?? locateProjectRoot();
  const path = projectsPath(resolvedRoot);
  if (existsSync(path)) {
    const parsed = (parse(readFileSync(path, "utf8")) ?? {}) as XmindProjectsFile;
    const value = parsed.projects?.[project];
    if (value) return validateProjectConfig(project, value);
  }
  return { root_name: project };
}

/** Build `{root_name}v{version}迭代用例` (appending `(#{zentao_module_id})` only when configured). */
export function buildRootName(version: string | undefined, project: string, root?: string): string {
  if (!version?.trim()) throw new Error(`XMind 根节点缺少版本号: ${project}`);
  const config = loadXmindProjectConfig(project, root);
  const normalized = version.trim().replace(/^v/i, "");
  const suffix = config.zentao_module_id ? `(#${config.zentao_module_id})` : "";
  return `${config.root_name}v${normalized}迭代用例${suffix}`;
}
