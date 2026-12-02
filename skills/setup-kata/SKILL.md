---
name: setup-kata
description: 检查本机环境、引导初始化 Kata 独立工作区（kata init / kata init --demo）并按需配置 GitHub、禅道、蓝湖或自动化执行器。用户要求安装配置 Kata、跑通首个示例或排查环境就绪状态时使用。
---
# Outcome

完成 Kata CLI 与工作区的非破坏式环境体检、零配置示例或真实项目初始化，并给出清晰的验证结果。

## Routing

| 用户意图 | 执行路径 |
| --- | --- |
| 首次体验或快速验证安装 | 检查运行时 → `kata init --demo` → 运行 lint 与 XMind 导出验证 |
| 在现有测试仓库初始化 Kata | 检查运行时 → `kata init --dry-run` 预览 → 确认后落盘并执行 `kata project scan` |
| 按需接入外部平台或自动化执行器 | `kata config doctor` / `kata automation doctor` → 按缺项指引配置私密模板或 `uv` |
| 已有就绪项目需修复目录骨架 | 转 `workspace-management` |

## Steps

1. 查明事实

   - 检查当前目录是否已存在 `kata.yaml` 或 `workspace/`，确认 `bun` / `kata` 命令可用；仅当用户明确需要运行 Python 自动化执行器时再检查 `uv` 与 Python `>=3.12`。
   - 运行 `kata config validate --tracked-only` 或 `kata project scan`（若已有项目）识别当前状态。
   - 完成条件：运行时就绪度、工作区现状及用户目标模式（零配置体验或正式项目初始化）已明确。

2. 确认关键决策

   - 若在非空业务目录初始化正式项目，先通过 `kata init --dry-run --project <name>` 展示拟创建文件，确认项目名与是否启用 `data-platform` 等领域预设。
   - 只有用户明确需要拉取私有 GitHub 仓库、禅道、蓝湖或真实平台环境时，才提示对应的 `config/examples/` 模板，不提前索要无关凭据。
   - 完成条件：目标目录、项目标识与可选集成范围已确认，无覆盖既有文件的风险。

3. 执行

   - 零配置体验执行 `kata init --demo`；正式项目执行 `kata init --project <name>`。
   - 如需配置私密集成，引导用户基于 `config/examples/` 在本地创建 `config/private/` 下的 `0600` 文件（或 CI 中设置 `KATA_SECRET_*`），绝不在对话中接收或回显明文密码与 Cookie。
   - 如需启用 Web UI 自动化执行器，运行 `kata automation setup --executor playwright-web-ui`。
   - 完成条件：初始化文件或受控环境准备已完成，未接触或泄露任何明文凭据。

4. 验证

   - 对新建或体验项目运行 `kata project scan --project <name>`、`kata cases lint --project <name> --exit-code` 与 `kata knowledge lint --project <name> --exit-code`。
   - 若为 `--demo` 模式，额外运行 `kata cases build` 验证 `.xmind` 导图成功生成；若启用了执行器，运行 `kata automation doctor --executor playwright-web-ui`。
   - 完成条件：骨架、用例 lint 与按需启用的 doctor 检查全部通过。

## Delivery

- 汇报工作区路径、已初始化项目名、验证通过项及 2 至 3 条可直接执行的下一步命令。
- 区分核心零配置已就绪能力与尚未配置的可选外部集成。

## Guardrails

- 禁止引导用户在聊天窗口粘贴密码、Token、Cookie 或 SSH 私钥。
- 未传入 `--force` 前禁止覆盖已存在的 `kata.yaml` 或用户用例文件。
- 仅使用用例编写、评审或缺陷分析能力时，不要求用户安装 Python 或浏览器驱动。

## References

- 人类开发者安装与快速上手文档：[../../INSTALL.md](../../INSTALL.md)
- 配置族与私密权限说明：[../../config/README.md](../../config/README.md)
