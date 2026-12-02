import type { Command } from "commander";
import { GithubIntegrationError, runGithubFetch } from "../integrations/github/fetch.ts";
import { outputJson } from "../lib/cli.ts";

function parsePositiveInt(raw: string, flag: string): number {
  if (!/^\d+$/.test(raw) || Number.parseInt(raw, 10) <= 0) {
    throw new GithubIntegrationError("INVALID_NUMBER", `${flag} 必须为正整数，当前为 "${raw}"`);
  }
  return Number.parseInt(raw, 10);
}

/** Build the `github` command for fetching Issues and Pull Requests as PRD or defect sources. */
export function registerGithub(program: Command): void {
  const github = program
    .command("github")
    .description("GitHub Issues / Pull Requests 集成（公开仓库免配置，私有仓库支持 token）");

  github
    .command("fetch")
    .description("抓取 GitHub Issue 或 Pull Request 标题、正文、标签与分支信息")
    .option("--url <url>", "GitHub Issue 或 PR 页面链接")
    .option("--repo <owner/repo>", "目标仓库（如 koco-co/kata）")
    .option("--issue <number>", "Issue 编号（正整数）")
    .option("--pr <number>", "Pull Request 编号（正整数）")
    .option("--output <dir>", "可选输出目录（同时落盘脱敏 JSON 与 Markdown 摘要）")
    .action(
      async (opts: {
        url?: string;
        repo?: string;
        issue?: string;
        pr?: string;
        output?: string;
      }) => {
        if (opts.issue !== undefined && opts.pr !== undefined) {
          throw new GithubIntegrationError("AMBIGUOUS_NUMBER", "--issue 与 --pr 只能指定一个");
        }
        const number =
          opts.issue !== undefined
            ? parsePositiveInt(opts.issue, "--issue")
            : opts.pr !== undefined
              ? parsePositiveInt(opts.pr, "--pr")
              : undefined;
        outputJson(
          await runGithubFetch({
            url: opts.url,
            repo: opts.repo,
            number,
            output: opts.output,
          }),
        );
      },
    );
}
