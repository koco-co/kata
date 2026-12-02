# Kata

<p align="center">
  <img src="https://img.shields.io/badge/Antigravity-Supported-4285F4?style=flat-square" alt="Antigravity" />
  <img src="https://img.shields.io/badge/Claude%20Code-Supported-D97757?style=flat-square&logo=claude&logoColor=white" alt="Claude Code" />
  <img src="https://img.shields.io/badge/Codex-Supported-000000?style=flat-square" alt="Codex" />
  <img src="https://img.shields.io/badge/Node.js-%3E%3D22-339933?style=flat-square&logo=node.js&logoColor=white" alt="Node.js 22+" />
  <img src="https://img.shields.io/badge/Bun-required-000000?style=flat-square&logo=bun&logoColor=white" alt="Bun" />
  <img src="https://img.shields.io/badge/Python-%3E%3D3.12-3776AB?style=flat-square&logo=python&logoColor=white" alt="Python 3.12+" />
  <img src="https://img.shields.io/badge/License-MIT-yellow.svg?style=flat-square" alt="MIT License" />
</p>

<p align="center">
  <strong>AI 原生 QA 工程工作台：将需求分析、规范用例、Python 自动化与可复核证据整合为同一条确定性流水线。</strong>
</p>

<p align="center">
  <a href="./README-EN.md">English</a> |
  <a href="./INSTALL.md">安装指南</a> |
  <a href="./config/README.md">配置说明</a> |
  <a href="./cli/README.md">CLI 参考</a>
</p>

Kata 面向 **Google Antigravity**、**Claude Code** 与 **OpenAI Codex**，把需求拆解、测试用例工程、缺陷分诊、跨执行器自动化、SSH2 基础设施诊断与领域知识沉淀封装为可复用的 Skill 与确定性 CLI。每个产物都有清晰目录边界，每次运行都有可审计的证据链。

## 30 秒零配置体验

无需任何外部平台账号或 Python 环境，即可在本地跑通完整用例链路：

```bash
git clone https://github.com/koco-co/kata.git && cd kata
bun install --frozen-lockfile && bun link

mkdir /tmp/kata-demo && cd /tmp/kata-demo
kata init --demo
kata cases lint --project demo
kata cases build --project demo --format xmind
kata knowledge lint --project demo
```

## 工作流与核心设计

```mermaid
flowchart LR
    A["需求 / GitHub Issue / 设计稿"] --> B["需求拆解"] --> C["规范 YAML 与 XMind"]
    D["已有用例 / 异常堆栈"] --> E["标准化与分诊"] --> F["根因与修复建议"]
    C --> G["Python + pytest 执行器"] --> H["Manifest、Allure 与证据链"]
    H -->|可选交接| I["Tide API 回归生成"]
```

- **AI 负责推理，CLI 负责门禁**：格式校验、路径路由、凭据边界与证据验收全部下沉到确定性脚本与 CLI，模型无法绕过门禁。
- **零软链多宿主兼容**：Skill 正文统一保存在根目录 `skills/<name>/SKILL.md`，通过 `.antigravity-plugin/`、`.claude-plugin/`、`.codex-plugin/` 与 `.agents/skills.json` 原生适配三端宿主，仓库内零符号链接，Windows 开箱可用。
- **100% Python + `pytest` 自动化产物**：所有生成的 Web UI、App UI 与 API 自动化测试代码统一限定为 Python + `pytest`（Web UI 使用 `playwright.sync_api`），不混用 JS/TS 测试脚本。
- **凭据与资产严格隔离**：平台 Cookie、Token 与基础设施凭据仅保存在本机 Git 忽略的 `config/private/` 或通过 CI `KATA_SECRET_*` 环境变量注入，绝不进入仓库、日志或测试产物。

## 能力地图

| Skill | 适用场景 | 核心产物 |
| --- | --- | --- |
| `setup-kata` | 本地环境体检、初始化 Demo 或业务工作区、按需配置外部适配器 | `kata.yaml`、`workspace/<project>/` |
| `test-case` | 从 PRD、GitHub Issue/PR、设计稿或历史文件编写、更新与标准化用例 | 规范 YAML、XMind、Markdown 导出 |
| `automation` | 为 Feature 动态选择执行器，完成 UI 探索、Python 测试生成、自愈与验收 | `pytest` 用例、manifest、Allure、evidence、`handoff.md` |
| `defect-analyze` | 分析异常堆栈、HTTP 失败、Git Diff 或关联缺陷生成回归报告 | 根因定位、影响面与修复建议 |
| `infra-diagnose` | 对已登记服务器或数据源执行受控 SSH2 连通性检查 | 脱敏 Markdown 诊断报告 |
| `domain-knowledge` | 沉淀、检索与校验项目业务规则、术语与踩坑记录 | 结构化知识库与 `_index.md` |
| `workspace-management` | 创建、自检与修复 `workspace/<project>/` 项目骨架 | 标准化项目目录结构 |

## 交互式 TUI 与纯 CLI

```bash
kata                              # TTY 下进入交互式 TUI
kata tui                          # 显式进入 TUI
kata --no-interactive <command>   # 脚本、CI 或 AI 调用保持纯 CLI 输出
kata cases build <id> --project <project>
```

详细命令与子命令说明见 [cli/README.md](./cli/README.md)。

## 自动化生命周期与 Tide 联动

`automation` Skill 从 `automation/*/executor.toml` 动态发现可用执行器，所有执行器共享同一套 CLI 生命周期：

```bash
kata automation setup --executor playwright-web-ui
kata automation doctor --executor playwright-web-ui
kata automation collect <feature-or-id> --project <project>
kata automation run <feature-or-id> --project <project> --env staging
kata runs verify --project <project-id> --run <logical-run-id>
```

只有同一次 execution/attempt 的 manifest、collection/run 状态、Allure、逐 case 证据、必需业务记录与 `kata runs verify` 全部通过，自动化交付才算成立。

如需与 [Tide](https://github.com/koco-co/tide) 联动开展接口测试生成，可导出标准化交接契约 `kata-tide-handoff.v1.json`：

```bash
kata runs export-tide-handoff --project <project-id> --run <logical-run-id>
```

## 项目结构

```text
kata/
├── skills/               # 7 个核心 QA Skill 唯一物理源码（零软链）
├── .antigravity-plugin/  # Google Antigravity 插件清单
├── .claude-plugin/       # Claude Code 插件清单
├── .codex-plugin/        # OpenAI Codex 插件清单
├── .agents/              # Agent Skills 索引清单（skills.json）
├── .github/              # CI 工作流与 Issue/PR 模板
├── .githooks/            # 仓库级 pre-push 门禁
├── automation/           # Executor 描述符、Python 底座与测试套件
├── artifacts/runs/       # Git 忽略的运行产物（manifest / Allure / evidence）
├── cli/                  # kata CLI、TUI 与集成适配器
├── config/               # 策略契约、配置模板与本机私密配置边界
├── scripts/              # 钩子安装与插件清单校验脚本
├── tests/                # CLI、集成与 Skill 契约测试
└── workspace/            # 项目输入、规范 YAML 用例与领域知识（含 demo）
```

## 开发与验证

```bash
bun install --frozen-lockfile
bun run ci                      # 控制面全量校验（策略、lint、docs、type-check、TS 测试）
bun scripts/check-plugin-manifests.ts  # 校验三端插件清单与无软链约束

# Python 自动化底座校验（需 uv 与 Python >= 3.12）
uv sync --locked --all-packages --all-groups
bun run check:automation-python
bun run test:automation-python
```

## License

MIT
