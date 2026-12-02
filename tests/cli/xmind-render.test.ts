import { describe, expect, it } from "bun:test";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import JSZip from "jszip";
import type { CaseItem, CasesFile } from "../../cli/lib/cases/types.ts";
import { renderXmindBuffer } from "../../cli/lib/cases/xmind/render.ts";
import {
  applyAllRightL1Layout,
  applyProgressiveFolding,
  buildL1Labels,
  buildL1Title,
  buildRootTitle,
  shouldUseStepsAsNotes,
} from "../../cli/lib/cases/xmind/xmind-render.ts";
import { buildRootName, loadXmindProjectConfig } from "../../cli/lib/xmind-rules.ts";

function tc(steps: number): CaseItem {
  return {
    id: "C0001",
    title: "t",
    priority: "P1",
    steps: Array.from({ length: steps }, (_, i) => ({ action: `s${i}`, expected: `e${i}` })),
  };
}

describe("applyProgressiveFolding", () => {
  it("returns folded content without mutating the source tree", () => {
    const source = [
      {
        rootTopic: {
          title: "root",
          branch: "folded",
          children: { attached: [{ title: "child", children: { attached: [{ title: "leaf" }] } }] },
        },
      },
    ];
    const folded = applyProgressiveFolding(source) as typeof source;
    expect(source[0]?.rootTopic.branch).toBe("folded");
    expect(folded[0]?.rootTopic.branch).toBeUndefined();
    expect(
      (folded[0]?.rootTopic.children.attached[0] as { branch?: string } | undefined)?.branch,
    ).toBe("folded");
  });
});

describe("L1 right layout", () => {
  it("sets the root structure so all L1 branches render on the right", () => {
    const content = [{ rootTopic: { title: "root", children: { attached: [] } } }];
    applyAllRightL1Layout(content);
    expect(
      (content[0] as { rootTopic: { structureClass?: string } }).rootTopic.structureClass,
    ).toBe("org.xmind.ui.logic.right");
  });
});

describe("root title builders", () => {
  it("loads the tracked demo mapping without requiring a ZenTao module id", () => {
    expect(loadXmindProjectConfig("demo")).toEqual({
      root_name: "示例项目",
    });
    expect(buildRootName("v1.0.0", "demo")).toBe("示例项目v1.0.0迭代用例");
  });
  it("falls back to project slug when unmapped and appends (#id) when zentao_module_id is set", () => {
    expect(buildRootName("v2.1.0", "order-service")).toBe("order-servicev2.1.0迭代用例");
    const host = mkdtempSync(join(tmpdir(), "kata-xmind-manifest-"));
    mkdirSync(join(host, "workspace"), { recursive: true });
    writeFileSync(
      join(host, "kata.yaml"),
      'schema_version: 1\nprojects:\n  billing:\n    root_name: 账单中心\n    zentao_module_id: "23"\n',
    );
    expect(buildRootName("v6.4.11", "billing", host)).toBe("账单中心v6.4.11迭代用例(#23)");
  });
  it("buildRootTitle delegates to the project mapping", () => {
    const meta = {
      project_name: "demo",
      requirement_name: "需求A",
      version: "v1.0.0",
    };
    expect(buildRootTitle(meta)).toBe("示例项目v1.0.0迭代用例");
  });
  it("rejects invalid path-like project names instead of accepting feature paths", () => {
    expect(() =>
      buildRootTitle({
        project_name: "v6.4.9/feature",
        requirement_name: "需求A",
        version: "v6.4.9",
      }),
    ).toThrow(/非法项目名/);
  });
});

describe("L1 metadata", () => {
  it("appends the optional case module id and labels the requirement id", () => {
    const meta = {
      project_name: "dataAssets",
      requirement_name: "【数据质量】邮件明细(#99999)",
      requirement_id: "15602",
      case_module_id: "10307",
    };
    expect(buildL1Title(meta)).toBe("【数据质量】邮件明细(#10307)");
    expect(buildL1Labels(meta)).toEqual(["(#15602)"]);
  });
  it("omits an empty case module suffix and a missing requirement label", () => {
    const meta = {
      project_name: "batchWorks",
      requirement_name: "【建投】导入数据支持中途停止测试",
      case_module_id: "",
    };
    expect(buildL1Title(meta)).toBe("【建投】导入数据支持中途停止测试");
    expect(buildL1Labels(meta)).toEqual([]);
  });
});

describe("shouldUseStepsAsNotes", () => {
  it("folds steps into notes only at 3+ steps by default", () => {
    expect(shouldUseStepsAsNotes(tc(2), { stepsAsNotes: true })).toBe(false);
    expect(shouldUseStepsAsNotes(tc(3), { stepsAsNotes: true })).toBe(true);
    expect(shouldUseStepsAsNotes(tc(3), {})).toBe(false);
  });
  it("honors an explicit threshold", () => {
    expect(shouldUseStepsAsNotes(tc(2), { stepsAsNotes: true, stepsAsNotesMinSteps: 2 })).toBe(
      true,
    );
  });
});

describe("requirements layout L1 labels", () => {
  const file = (requirementId = "13183", moduleId?: string): CasesFile => ({
    meta: {
      title: "T",
      feature_id: "f",
      project_id: "data-assets",
      case_module_id: "10826",
      layout: "requirements",
      requirement_id: "15911",
    },
    requirements: [
      {
        requirement_id: requirementId,
        title: "R1",
        source: "x",
        ...(moduleId ? { module_id: moduleId } : {}),
      },
    ],
    cases: [
      {
        id: "C0001",
        title: "c1",
        priority: "P1",
        requirement_id: requirementId,
        steps: [{ action: "a", expected: "e" }],
      },
    ],
  });

  async function l1Topics(source: CasesFile): Promise<Array<{ title: string; labels: string[] }>> {
    const buffer = await renderXmindBuffer(source, "dataAssets", {
      version: "v7.0.0",
      featureKey: "f",
    });
    const zip = await JSZip.loadAsync(buffer);
    const contentEntry = zip.file("content.json");
    if (!contentEntry) throw new Error("missing content.json");
    const content = JSON.parse(await contentEntry.async("string"));
    return content[0].rootTopic.children.attached.map(
      (topic: { title: string; labels?: string[] }) => ({
        title: topic.title,
        labels: topic.labels ?? [],
      }),
    );
  }

  it("appends the ZenTao module id to the L1 title and tags the requirement id", async () => {
    expect(await l1Topics(file("15911", "10834"))).toEqual([
      { title: "R1 (#10834)", labels: ["(#15911)"] },
    ]);
  });

  it("tags the sub-requirement id when it differs from the parent id", async () => {
    expect(await l1Topics(file("13183"))).toEqual([{ title: "R1", labels: ["(#13183)"] }]);
  });
});
