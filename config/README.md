# Kata 运行时配置

Kata 按职责将配置分为三个区域：

```text
config/policies/   强制契约：产物路由、用例 lint、SQL 方言、XMind 映射
config/private/    私密配置：环境、集成、基础设施和源码仓库
config/examples/   与 private 结构对应的脱敏模板，全部纳入 Git
```

`config/private/` 权限必须为 `0700`，其中每个私密 YAML 必须为 `0600`；
`kata config doctor` 会检查两者。整个私密目录均被 Git 忽略，任何真实值都不得提交。
`config/policies/`、`config/examples/` 和本 README 必须纳入 Git。executor 的运行时配置归属
`automation/<executor>/`，不得重新引入跨 executor 的 `config/automation/`。自动化运行时代码也必须
归属已登记 executor，禁止重新创建 `runtime/automation/` 共享层。

`policies/repo-policy.yaml` 同时锁定根目录文档边界：贡献与工程规则统一维护在
`AGENTS.md`（`CLAUDE.md` 为纯文本入口指引，不使用符号链接），不再保留独立的 `CONTRIBUTING.md`。

每个私密配置文件只对应一个脱敏模板，精确关系由下方生成区维护。模板只保留字段结构、
默认行为和填写说明，可以复制使用，但不得写入真实地址、Cookie、密码、Webhook、签名密钥、
SSH 指纹或内部仓库拓扑。已有本机私密文件不会被文档生成命令覆盖。

linked worktree 按文件读取私密配置：当前 worktree 中的文件优先，缺失时回退主工作树；
`kata config doctor` 检查实际生效的私密根，不会因为主工作树已有配置而创建第二套本地目录。
`kata env cookie set` 在 linked worktree 中会生成本地覆盖文件，不修改主工作树共享文件。
`kata config show` 对私密文件只输出整体脱敏占位符，不展示值、数字、布尔开关或动态对象名。

配置应通过 CLI 检查和写入；本目录不提供额外的 Agent 指令层。

```bash
kata config doctor
kata config doctor --scope infra
kata infra credentials set <credential-name> --username <username>
kata infra trust-host <host> --fingerprint <SHA256 fingerprint>
kata infra inspect <host> --check connectivity --project <project>
```

`private/repositories.yaml` 中每个仓库必须声明 `project`、release `branch`，以及非空的
`modules`、`customers` 选择器。只有明确适用于全部模块或客户时才使用字面量 `"*"`。
`kata repos prepare --project ... --module ... --customer ...` 只更新匹配仓库；无匹配时阻断。

`policies/xmind-mapping.yaml` 与独立工作区根目录的 `kata.yaml` 共同提供 XMind 根标题配置。
`zentao_module_id` 为可选字段（仅在对接禅道导入时追加 `(#ID)` 后缀）；未配置映射的项目默认以项目名作为根标题。

`policies/cases-lint.yaml` 只由 `kata cases lint` 和 `kata cases build` 加载，模型编写用例时不得
直接读取它。模型的编写规范以 `skills/test-case/examples/cases.yaml` 及其引用的
`examples/best-practices.md` 为准；policy 负责通用用例质量把关，数仓数据源与分区 SQL 规则仅在启用
`data-platform` 预设时生效。`kata cases build` 在内容 lint 通过前不会写入 XMind 或其他派生产物。

本地交互式开发时，集成凭据从 `config/private/integrations/` 读取；在 CI 流水线或传入 `--no-interactive` /
`KATA_ALLOW_ENV_SECRETS=1` 时，可通过显式的 `KATA_SECRET_*` 环境变量覆盖集成 Token、Cookie 或测试环境会话。
仓库不会自动加载根目录 `.env`，也不提供旧 dotenv 配置迁移。

ZenTao 拉取凭据与 `kata zentao create` 的产品、模块和负责人映射共用
`private/integrations/zentao.yaml`；tracked example 同时说明两部分，不再维护第二份创建配置。

将 `KATA_WORKSPACE_ROOT` 设置为绝对路径，可以把项目工作区移出框架仓库。CLI 将项目解析到
`<KATA_WORKSPACE_ROOT>/<project>`，而不是仓库内的 `workspace/`，从而让真实项目数据保留在
私密位置，框架仓库只保存脱敏的最小 fixture。

<!-- BEGIN GENERATED -->

配置族一览（由 config 注册表派生，禁止手改）:

| 族 | 职责 | 私密性 | 说明 | example 模板 |
| --- | --- | --- | --- | --- |
| `environments` | secret | 私密 | 平台 URL、Cookie、租户、项目、数据源与写入安全边界 | `config/examples/environments/env.example.yaml` |
| `integrations` | secret | 私密 | GitHub、Lanhu、ZenTao、通知（DingTalk/Feishu/WeCom/SMTP）集成配置 | `config/examples/integrations/github.example.yaml`<br>`config/examples/integrations/lanhu.example.yaml`<br>`config/examples/integrations/zentao.example.yaml`<br>`config/examples/integrations/notify.example.yaml` |
| `infrastructure` | secret | 私密 | SSH 主机、数据源、凭据 profile 与已核验指纹 | `config/examples/infrastructure/hosts.example.yaml`<br>`config/examples/infrastructure/data_sources.example.yaml`<br>`config/examples/infrastructure/credentials.example.yaml` |
| `repositories` | secret | 私密 | 本机源码仓库路径、分支与筛选范围 | `config/examples/repositories.example.yaml` |
| `repo-policy` | contract | 跟踪 | 仓库产物路由与命名契约（repo lint / bun run check 读取） | — |
| `cases-lint` | contract | 跟踪 | 用例内容硬闸（标题、前置条件、步骤、禁用词、数据与 SQL 契约） | — |
| `sql-profiles` | contract | 跟踪 | SQL 方言契约（方言 profile、必需/禁用片段与占位符） | — |
| `xmind-mapping` | contract | 跟踪 | XMind 根标题与 ZenTao 模块 ID 映射契约 | — |

私密配置与脱敏模板对应（由注册表派生，禁止手改）:

| 私密配置 | 脱敏模板 | 用途 |
| --- | --- | --- |
| `config/private/environments/<name>.yaml` | `config/examples/environments/env.example.yaml` | 平台 URL、Cookie、租户、项目、数据源与写入安全边界 |
| `config/private/integrations/github.yaml` | `config/examples/integrations/github.example.yaml` | GitHub、Lanhu、ZenTao、通知（DingTalk/Feishu/WeCom/SMTP）集成配置 |
| `config/private/integrations/lanhu.yaml` | `config/examples/integrations/lanhu.example.yaml` | GitHub、Lanhu、ZenTao、通知（DingTalk/Feishu/WeCom/SMTP）集成配置 |
| `config/private/integrations/zentao.yaml` | `config/examples/integrations/zentao.example.yaml` | GitHub、Lanhu、ZenTao、通知（DingTalk/Feishu/WeCom/SMTP）集成配置 |
| `config/private/integrations/notify.yaml` | `config/examples/integrations/notify.example.yaml` | GitHub、Lanhu、ZenTao、通知（DingTalk/Feishu/WeCom/SMTP）集成配置 |
| `config/private/infrastructure/hosts.yaml` | `config/examples/infrastructure/hosts.example.yaml` | SSH 主机、数据源、凭据 profile 与已核验指纹 |
| `config/private/infrastructure/data_sources.yaml` | `config/examples/infrastructure/data_sources.example.yaml` | SSH 主机、数据源、凭据 profile 与已核验指纹 |
| `config/private/infrastructure/credentials.yaml` | `config/examples/infrastructure/credentials.example.yaml` | SSH 主机、数据源、凭据 profile 与已核验指纹 |
| `config/private/repositories.yaml` | `config/examples/repositories.example.yaml` | 本机源码仓库路径、分支与筛选范围 |

<!-- END GENERATED -->
