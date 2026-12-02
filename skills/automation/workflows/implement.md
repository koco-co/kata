# Phase 2：实现

## 1. 建立逐 case 实现计划与无障碍树探测

- 完整读取选中 executor guide 与 [../references/conventions.md](../references/conventions.md)。
- 对每个 canonical case 列出真实动作、业务断言、前置数据、隔离策略、副作用和必需业务记录。
- 对 UI executor 采用宿主自适应可访问性树探测（优先调用当前宿主原生 Browser 能力、已挂载的浏览器 MCP 快照或命令行无障碍树快照）获取真实语义角色、表单标签与可访问名称；对 API/App executor 按 guide 探测真实目标，绝不盲猜脆弱选择器或接口字段。
- 完成条件：每个目标 case 有独立实现计划与真实可访问性快照依据，书面用例与真实系统差异已记录并正确分流。

## 2. 先定义失败合同

- 先添加或更新能证明目标行为、边界和错误处理的测试；确认缺实现时测试确实失败。
- 一条 canonical case 对应一个可收集 item；identity 绑定方式和文件布局完全服从选中 guide。
- 不生成自然语言占位实现，不用 skip、预期失败或空断言表示进度。
- 完成条件：红灯对应待实现行为，而不是环境、语法或错误的测试装配。

## 3. 实现真实业务流程

- 只在 `automation/<executor>/` 的已登记 suite 内实现；共享能力先放项目 suite，确有跨 suite 复用再提升。
- 使用真实业务动作和可读回的结果断言；创建记录时使用 executor 提供的隔离身份能力，确保并行安全和可追踪。
- 禁止直接引导认证、另建非受控客户端、mock 被测业务、硬编码环境或绕过 executor 的安全 fixture。
- 完成条件：实现覆盖 YAML 动作与预期，失败不会被吞掉，业务记录与 evidence policy 一致。

## 4. 逐条验证与可审计定位器修复（Auditable Healer）

- 运行受影响的离线测试、格式、类型和 executor guide 指定的检查；只通过 `kata automation collect` 验证正式 collection。
- 将失败归类为产品缺陷、定位器漂移、实现错误、数据问题、权限问题或环境问题；只修本任务范围内的实现错误。
- 当页面结构微调导致定位器漂移但业务语义未变时，重采当前页面可访问性快照生成最小定位器修复 diff 供人工审阅确认，严禁静默修改业务断言或放宽预期结果。
- 不自动重试，不删除失败产物；环境或产品阻塞保留强断言并如实交付。
- 完成条件：每个 case 有精确 collection 结果或明确失败分类，定位器自愈变更可审计且未篡改业务断言。

## 5. 更新 canonical implementation 状态

- 只有真实实现存在、离线门禁通过且正式 collect 精确时，才把对应 implementation 从 planned 改为 active。
- effects 与 business record policy 来自业务语义，不因实现方便机械改写。
- 运行 `kata cases lint --project <project> --feature <feature> --exit-code`，确认 YAML 合同有效。
- 完成条件：代码、collection 与 active 状态三者一致；未实现或未收集成功的 case 保持 planned。

满足 [worker.md](../prompts/worker.md) 委派条件时可按其委派实现；完成后进入 [deliver.md](deliver.md)。
