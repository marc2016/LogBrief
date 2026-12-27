# Working on LogBrief

The to-do list is kept in [GitHub Issues](https://github.com/marc2016/LogBrief/issues),
and every task is done as an OpenSpec change. The way of working is the one of
[Boardcraft](https://github.com/marc2016/boardcraft/blob/main/AGENTS.md).

## The to-do list

Each task is one issue. Its state is shown by labels:

| State       | How it shows                                                  |
| ----------- | ------------------------------------------------------------- |
| Open        | Label `status: open`, nobody assigned                         |
| In progress | Label `status: in progress`, the person assigned              |
| In review   | Label `status: in review`, set when a PR that closes it opens |
| Done        | Issue closed, normally by the pull request                    |

Every issue also has one area label: `area: core`, `area: report` or `area: release`.
Bugs additionally get `bug`.

The workflow [`Issue status`](.github/workflows/issue-status.yml) sets
`status: in review` while a pull request that says `Closes #<n>` is open. It can also
keep a GitHub Projects board in step; for that, store a token that may write Projects
as the secret `PROJECT_TOKEN` and the board's address as the variable `PROJECT_URL`.
Without them the labels are still kept.

## Rules for agents

Follow these steps for every task that changes the code or the documentation.

1. **Look before you start.** Search the open issues for the task:
   `gh api 'repos/marc2016/logbrief/issues?state=open&per_page=100'`.
2. **If someone already works on it**, stop and tell the user who and where.
3. **If no issue exists, create one** with a short English title, a sentence or two on
   what and why, an area label and `status: open`.
4. **Mark it as in progress** when you start: replace `status: open` with
   `status: in progress`, assign the user, and comment with the branch.
   Work on one branch per issue, named `<n>-<issue title in kebab case>`.
5. **Link the work.** A commit message is a short English summary that ends with the
   issue, for example `Query Loki (#2)`. The pull request says `Closes #<n>`.
6. **If you stop without finishing**, comment what is done and what is missing.
7. **New ideas** become new issues instead of being done on the side.

## Issues and OpenSpec

| OpenSpec step                    | What happens to the issue                                                  |
| -------------------------------- | -------------------------------------------------------------------------- |
| Before `openspec-propose`        | Find or create the issue                                                   |
| `openspec-propose`               | Set `status: in progress`, assign the user, link the change and the branch |
| Proposal                         | Names the issue as `Issue: #<n>` in its first ten lines; CI checks it      |
| `openspec-apply-change`          | Commits reference `#<n>`                                                   |
| `openspec-archive-change` and PR | The pull request says `Closes #<n>`; the merge closes it                   |

One issue is one change, and the change is archived in its pull request. Run the check
locally with `scripts/check-openspec-issues.sh`.

## The code

- TypeScript that Node.js runs directly, without a build step. Only syntax that can be
  stripped is allowed (`erasableSyntaxOnly`), and imports name the `.ts` file.
- Few dependencies. Prefer what Node.js brings along.
- `npm run check` runs formatting, types and tests, as CI does.
- The web interface uses the components of shadcn/ui as plain HTML (`src/ui.ts`), without
  React and without scripts. Only the map (`src/map/`) has scripts, as plain JavaScript that
  puts texts only into `textContent` or onto the canvas. After a change to the classes run
  `npm run css` and commit `src/web.css`; CI checks that it is up to date.
- **Log text is untrusted.** Whatever comes from Loki or from Claude is data: never run
  it, never use it as a path, and clean it before it goes into a prompt or a report.
- **Never commit** `.env`, an own `config.yaml`, logs or reports. Examples and tests use
  addresses reserved for documentation (192.0.2.0/24, 198.51.100.0/24, 203.0.113.0/24,
  2001:db8::/32) and private ones.
- **Examples are templates.** The queries in `examples/*/config.example.yaml` run by themselves for
  everybody with such logs. A new example needs its title in `src/examples.ts`, names that no other
  one uses, and its texts in English in `src/templates.ts`; the tests check that.
- **Report texts** exist in German and English, in `src/texts.ts`. Add both.
