# 安装与快速上手指南

> 如果你希望由本地 AI 编程助手（Antigravity、Claude Code 或 Codex）自动完成环境检查与初始化引导，可以直接触发 `setup-kata` Skill（位于 `skills/setup-kata/SKILL.md`）。

## 1. 环境要求

### 核心控制面（编写用例、知识沉淀、缺陷分析、XMind 构建）

| 工具 | 最低版本 | 检查命令 |
| --- | --- | --- |
| Node.js | `22` | `node --version` |
| Bun | `>= 1.3` | `bun --version` |
| Git | 任意受支持版本 | `git --version` |

支持 **Google Antigravity**、**Claude Code** 与 **OpenAI Codex** 作为 AI 宿主；三端共享 `skills/` 物理目录，仓库内不含任何符号链接，Windows / macOS / Linux 均可直接克隆使用。

### 自动化执行器（仅运行真实 UI/API 自动化时需要）

| 工具 | 版本要求 | 说明 |
| --- | --- | --- |
| Python | `>= 3.12` | 仅在使用 Python 执行器（如 `playwright-web-ui`）时按需安装 |
| uv | `>= 0.11.28, < 0.12` | 管理执行器虚拟环境与锁定依赖 |

## 2. 安装控制面依赖

```bash
git clone https://github.com/koco-co/kata.git && cd kata
bun install --frozen-lockfile
bun link   # 把 kata 命令注册到 Bun 全局 bin 目录（通常为 ~/.bun/bin）
```

如果不执行 `bun link`，也可以使用 `bun run cli/bin/kata.ts <command>` 直接调用。

## 3. 两分钟零配置体验（Demo）

无需配置任何外部平台账号或 Python 环境，即可在独立目录或当前仓库体验完整用例工程链路：

```bash
# 在任意空目录初始化零配置 Demo 工作区（生成 kata.yaml 与 workspace/demo/）
mkdir my-qa && cd my-qa
kata init --demo

# 校验规范 YAML 用例、导出 XMind 思维导图、校验领域知识
kata cases lint --project demo
kata cases build --project demo --format xmind
kata knowledge lint --project demo
```

创建自己的独立业务项目工作区：

```bash
kata init --project payments
```

命令会生成独立的 `kata.yaml` 与 `workspace/payments/` 骨架（`features/`、`knowledge/`），并默认启用通用用例校验规则。

## 4. 交互式 TUI 与纯 CLI

人类用户可在终端进入交互界面浏览项目、版本与 Feature，并执行 `Lint / Build`：

```bash
kata                              # TTY 下进入 TUI
kata tui                          # 显式进入 TUI
kata --no-interactive <command>   # 脚本、CI 或 AI 调用保持纯 CLI 输出
```

更多说明见 [cli/README.md](./cli/README.md#kata-tui)。

## 5. 可选外部集成与 CI 环境变量

Kata 支持按需接入多种外部系统。本机私密配置统一存放在 Git 忽略的 `config/private/` 目录，参考模板位于 `config/examples/`：

### GitHub Issues / PR（通用开源适配）

```bash
mkdir -p config/private/integrations
cp config/examples/integrations/github.example.yaml config/private/integrations/github.yaml
chmod 700 config/private/integrations && chmod 600 config/private/integrations/github.yaml

# 拉取指定 Issue 或 PR 用于需求分析与用例生成
kata github fetch --repo owner/repo --issue 42
kata github fetch --repo owner/repo --pr 15
```

### CI / 无头环境凭据注入

在 CI/CD 流水线中，无需把凭据写入磁盘文件，可通过环境变量显式覆盖：

- `KATA_SECRET_GITHUB_TOKEN`：GitHub API Token
- `KATA_SECRET_ENV_<NAME>_COOKIE`：平台测试环境 Cookie（`<NAME>` 为环境名大写）
- `KATA_SECRET_ZENTAO_COOKIE` / `KATA_SECRET_ZENTAO_PASSWORD`：禅道凭据
- `KATA_SECRET_LANHU_COOKIE`：蓝湖凭据

### 平台环境（用于 UI/API 自动化）

```bash
mkdir -p config/private/environments
chmod 700 config/private/environments
kata env add staging --url https://platform.example
chmod 600 config/private/environments/staging.yaml
printf '%s' "$COOKIE" | kata env cookie set staging --stdin
kata env doctor staging --offline
```

### 可选适配器（禅道 / 蓝湖 / 通知 / SSH2 基础设施 / 源码仓）

```bash
# 禅道、蓝湖、通知
cp config/examples/integrations/lanhu.example.yaml config/private/integrations/lanhu.yaml
cp config/examples/integrations/zentao.example.yaml config/private/integrations/zentao.yaml
cp config/examples/integrations/notify.example.yaml config/private/integrations/notify.yaml

# SSH2 服务器与数据源只读诊断
mkdir -p config/private/infrastructure
cp config/examples/infrastructure/hosts.example.yaml config/private/infrastructure/hosts.yaml
cp config/examples/infrastructure/data_sources.example.yaml config/private/infrastructure/data_sources.yaml
cp config/examples/infrastructure/credentials.example.yaml config/private/infrastructure/credentials.yaml
kata config doctor
kata infra inspect <host> --check connectivity --project <project>

# 源码仓库（.repos/ 目录 gitignored，writable: false 由 kata repos 强制只读保护）
cp config/examples/repositories.example.yaml config/private/repositories.yaml
kata repos list
```

## 6. 准备并运行 Python 自动化执行器

当需要实现或运行真实浏览器 / 接口自动化时，再安装 Python `>= 3.12` 与 `uv`，并通过统一的 CLI 生命周期驱动执行器：

```bash
uv sync --locked --all-packages --all-groups
kata automation setup --executor playwright-web-ui
kata automation doctor --executor playwright-web-ui
kata automation collect <feature-or-requirement-id> --project <workspace-name>
kata automation run <feature-or-requirement-id> --project <workspace-name> --env staging
kata runs verify --project <project-id> --run <logical-run-id>
```

所有生成的 UI 与接口自动化测试代码统一为 **Python + `pytest`**（`playwright.sync_api`）。运行产物写入 Git 忽略的 `artifacts/runs/<project-id>/<logical-run-id>/`，仅当同一 execution/attempt 的 collection、run、Allure、逐 case 证据、必需业务记录与 `kata runs verify` 全部通过时才判定交付通过。

如果需要将运行产物交接给 [Tide](https://github.com/koco-co/tide) 进行 API 接口回归测试生成，可执行：

```bash
kata runs export-tide-handoff --project <project-id> --run <logical-run-id>
```

## 7. 仓库开发与全量校验

```bash
bun run check                   # 策略、用例 lint、config docs、knowledge lint、Biome
bun run type-check              # TypeScript 严格类型检查
bun run test                    # 全量 TypeScript 测试
bun scripts/check-plugin-manifests.ts  # 校验三端插件清单与无软链约束
bun run ci                      # 一键执行以上控制面全量门禁

# Python 自动化底座门禁
bun run check:automation-python # uv lock、ruff format/check、pyright
bun run test:automation-python  # Python executor 单元与契约测试
```

`bun install` 会自动配置仓库级 `.githooks/pre-push` 钩子；如需手动安装可执行 `bun run setup-hooks`。
