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
  <strong>AI-native QA engineering workspace: turn requirements, canonical test cases, Python automation, and verifiable evidence into one deterministic pipeline.</strong>
</p>

<p align="center">
  <a href="./README.md">中文</a> |
  <a href="./INSTALL.md">Installation</a> |
  <a href="./config/README.md">Configuration</a> |
  <a href="./cli/README.md">CLI Reference</a>
</p>

Kata is built for **Google Antigravity**, **Claude Code**, and **OpenAI Codex**. It packages requirement decomposition, test case engineering, defect triage, executor-based automation, SSH2 infrastructure checks, and domain knowledge into reusable Skills and a deterministic CLI. Every artifact has a clear boundary, and every run leaves an auditable evidence trail.

## 30-Second Zero-Config Quickstart

Try the full case engineering workflow locally without any external platform credentials or Python setup:

```bash
git clone https://github.com/koco-co/kata.git && cd kata
bun install --frozen-lockfile && bun link

mkdir /tmp/kata-demo && cd /tmp/kata-demo
kata init --demo
kata cases lint --project demo
kata cases build --project demo --format xmind
kata knowledge lint --project demo
```

## Workflow and Architecture

```mermaid
flowchart LR
    A["PRD / GitHub Issue / Design"] --> B["Decompose"] --> C["Canonical YAML & XMind"]
    D["Existing Cases / Stacktraces"] --> E["Normalize & Triage"] --> F["Root Cause & Fixes"]
    C --> G["Python + pytest Executor"] --> H["Manifest, Allure & Evidence"]
    H -->|Optional Handoff| I["Tide API Test Generation"]
```

- **AI reasons, CLI enforces**: Schema validation, path routing, credential boundaries, and evidence verification live in deterministic scripts and CLI commands so quality gates cannot be bypassed.
- **Zero-symlink tri-host plugins**: `skills/<name>/SKILL.md` is the single physical source of truth, wired into `.antigravity-plugin/`, `.claude-plugin/`, `.codex-plugin/`, and `.agents/skills.json` with zero Git symlinks for native Windows, macOS, and Linux compatibility.
- **100% Python + `pytest` test output**: All generated Web UI, App UI, and API test suites use Python and `pytest` (`playwright.sync_api` for Web UI), keeping a single test language across executors.
- **Strict secret isolation**: Cookies, tokens, and infrastructure credentials stay in gitignored `config/private/` files or CI `KATA_SECRET_*` environment variables, never entering Git, logs, or test artifacts.

## Capability Map

| Skill | Use it for | Main artifacts |
| --- | --- | --- |
| `setup-kata` | Check local prerequisites, initialize a demo or project workspace, and configure optional adapters | `kata.yaml`, `workspace/<project>/` |
| `test-case` | Draft, update, import, and lint cases from PRDs, GitHub Issues/PRs, designs, or legacy files | Canonical YAML, XMind, Markdown exports |
| `automation` | Select an executor, explore UI, generate Python `pytest` suites, self-heal locators, and verify runs | `pytest` suites, manifest, Allure, evidence, `handoff.md` |
| `defect-analyze` | Analyze stacktraces, HTTP failures, Git diffs, or bug reports | Root cause, impact scope, repair guidance |
| `infra-diagnose` | Run controlled SSH2 connectivity checks for hosts and data sources | Redacted Markdown diagnosis reports |
| `domain-knowledge` | Capture, query, and lint product rules, terminology, and pitfalls | Structured knowledge entries and `_index.md` |
| `workspace-management` | Scaffold, inspect, and repair `workspace/<project>/` directories | Standardized project skeleton |

## Interactive TUI and Plain CLI

```bash
kata                              # open interactive TUI on a TTY
kata tui                          # explicit TUI entry
kata --no-interactive <command>   # plain CLI output for scripts, CI, or AI agents
kata cases build <id> --project <project>
```

See [cli/README.md](./cli/README.md) for the full command reference.

## Automation Lifecycle and Tide Handoff

The `automation` Skill discovers executors from `automation/*/executor.toml`. All executors share the same CLI lifecycle:

```bash
kata automation setup --executor playwright-web-ui
kata automation doctor --executor playwright-web-ui
kata automation collect <feature-or-id> --project <project>
kata automation run <feature-or-id> --project <project> --env staging
kata runs verify --project <project-id> --run <logical-run-id>
```

An automation delivery passes only when the exact same execution and attempt has matching manifest records, Allure results, per-case evidence, required business records, and a passing `kata runs verify`.

To hand off verified run artifacts to [Tide](https://github.com/koco-co/tide) for API regression test generation, export a `kata-tide-handoff.v1.json` contract:

```bash
kata runs export-tide-handoff --project <project-id> --run <logical-run-id>
```

## Project Layout

```text
kata/
├── skills/               # single physical source of truth for the 7 QA Skills (no symlinks)
├── .antigravity-plugin/  # Google Antigravity plugin manifest
├── .claude-plugin/       # Claude Code plugin manifest
├── .codex-plugin/        # OpenAI Codex plugin manifest
├── .agents/              # Agent Skills index (skills.json)
├── .github/              # CI workflows and issue/PR templates
├── .githooks/            # repo-level pre-push gate
├── automation/           # executor descriptors, Python packages, and suites
├── artifacts/runs/       # gitignored run artifacts (manifest / Allure / evidence)
├── cli/                  # kata CLI, TUI, and platform integrations
├── config/               # policy contracts, example templates, and private boundaries
├── scripts/              # hook setup and plugin manifest verification scripts
├── tests/                # CLI, integration, and Skill contract tests
└── workspace/            # project inputs, canonical YAML cases, and knowledge (includes demo)
```

## Development and Validation

```bash
bun install --frozen-lockfile
bun run ci                      # full control-plane gates (policy, lint, docs, type-check, TS tests)
bun scripts/check-plugin-manifests.ts  # verify tri-host manifests and zero symlinks

# Python automation gates (requires uv and Python >= 3.12)
uv sync --locked --all-packages --all-groups
bun run check:automation-python
bun run test:automation-python
```

## License

MIT
