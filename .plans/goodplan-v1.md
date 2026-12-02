# GoodPlan v1 — build plan

**Status:** draft, awaiting approval · **Created:** 2026-12-01

Build GoodPlan:

- a `/good-plan` skill that writes validated `.plan.json` files,
- a `/open-plan` skill that opens a plan in a dark-mode browser UI served from localhost,
- a runner that executes selected steps one at a time, each in a fresh agent session over ACP (Agent Client Protocol), with Codex and Cursor built in and other ACP agents configurable.

> This build plan is markdown on purpose. Plans that GoodPlan itself creates will be `.plan.json`.

## Decisions

- **Language:** TypeScript on Node 20+. One `npx goodplan` command. The UI is bundled with esbuild into static assets, so it works offline.
- **Skills:** `/good-plan` always creates the plan; `/open-plan` opens it. Each skill is one `SKILL.md`, installed for Claude Code, Cursor and Codex.
- **Diagrams:** Mermaid for now. It sits behind a `DiagramRenderer` registry keyed by `diagram.type`, so nicer, colourful SVG renderers can replace it later without changing the plan format or the UI.
- **Projects later:** a plan's `kind` is `"task"` in v1; `"project"` is reserved. `parentId` is reserved for linking a task to its project. The UI uses a view registry (`plan` view now, `kanban` later). Saved state is keyed by plan ID, not file path.
- **Runs live in the server, not the browser tab.** The browser is only a client over REST and SSE, so closing the tab doesn't stop a run.
- **When a step counts as successful:** the agent finishes normally (ACP stopReason `end_turn`) **and** its last line is a `GOODPLAN_RESULT` JSON line reporting success. Anything else counts as failure.

## Architecture

```mermaid
flowchart LR
  A[Agent in Zed / Cursor / VS Code] -- /good-plan --> CLI[goodplan CLI]
  CLI -- validate + save --> P[(.plans/*.plan.json)]
  A -- /open-plan --> CLI
  CLI -- start or reuse --> S[Local server 127.0.0.1]
  CLI -- open --> B[Default browser]
  B <-- REST + SSE --> S
  S --> R[Runner queue]
  R -- fresh session per step --> ACP[ACP agents: Codex, Cursor, custom]
  R --> ST[(.plans/.goodplan: progress, transcripts)]
```

## Layout

```
skills/good-plan/SKILL.md      skills/open-plan/SKILL.md
schema/plan.v1.schema.json
src/{cli,schema,store,server,launch,acp,runner}
web/            UI: views/, renderers/diagrams/, dark theme
test/           unit, mock ACP agent, Playwright e2e
.plans/         plans (committed)
.plans/.goodplan/   saved progress and transcripts (gitignored)
```

## Steps

### 1. `s-scaffold`: Scaffold the repo
Depends on: none

Set up `package.json` (with a `goodplan` bin), TypeScript, esbuild, vitest, eslint/prettier, and `.gitignore` (including `.plans/.goodplan/`). Add CI on ubuntu, macOS and Windows.

- [ ] `npm ci && npm run build && npm test` passes on all three CI operating systems
- [ ] `npx goodplan --version` prints the version

### 2. `s-schema`: Plan schema v1 and validator
Depends on: `s-scaffold`

The JSON Schema covers: `schemaVersion`, `id`, `kind`, `parentId`, `title`, `summary`, `context` (markdown), `diagrams[{id, type, source}]`, and `steps[{id, title, description, dependsOn, acceptance}]`.

The validator also checks what the schema can't:
- step IDs are unique and match `^s-[a-z0-9-]+$`,
- every `dependsOn` target exists,
- there are no dependency cycles,
- `kind: project` is rejected in v1 with a clear message.

Error messages must be clear enough for an agent to fix the plan in one retry.

- [ ] Valid example plans pass
- [ ] A test fixture for each type of error fails with a message naming the field and the step ID

### 3. `s-store`: Local state store
Depends on: `s-schema`

Each plan's state lives under `.plans/.goodplan/<planId>/`:
- `progress.json`: each step's status (pending, running, succeeded or failed)
- `runs/<runId>.json`
- `transcripts/<stepId>/<attempt>.jsonl`

Writes are atomic (write a temp file, then rename). The plan file stays the source of truth for content. State is keyed by step ID, so editing a plan keeps its progress as long as step IDs don't change.

- [ ] A test shows that killing the process mid-write never leaves a corrupt `progress.json`
- [ ] Renaming a step's title keeps its progress; deleting a step leaves its state unused without crashing

### 4. `s-cli`: CLI
Depends on: `s-schema`

Commands:
- `goodplan validate <file|->`
- `goodplan save <file|->`: validate, then write `.plans/<id>.plan.json`
- `goodplan open <plan>`: make sure the server is running, then open the browser
- `goodplan serve`
- `goodplan stop`

Exit codes and a `--json` output option make the CLI easy for agents to call.

- [ ] `save` refuses an invalid plan with exit code 2 and prints the errors
- [ ] `save` refuses to silently overwrite an existing plan that has a different `id`

### 5. `s-skills`: `/good-plan` and `/open-plan` skills, plus installer
Depends on: `s-cli`

`skills/good-plan/SKILL.md` defines:
- the plan structure,
- how to choose stable step IDs,
- rules for acceptance criteria: observable, testable, and each step runnable by a fresh agent that has only the plan as context,
- the flow: draft the plan, run `goodplan save`, fix any errors, then open the plan.

`skills/open-plan/SKILL.md` runs `goodplan open`.

`goodplan install-skills [--claude|--cursor|--codex]` copies the skills to where each agent looks for them.

- [ ] In Claude Code, `/good-plan <task>` saves a valid plan and opens it
- [ ] The installer can be run repeatedly without side effects and prints where it wrote files

### 6. `s-launch`: Cross-platform browser launcher
Depends on: `s-scaffold`

Open the default browser with:
- macOS: `open`
- Linux: `xdg-open`
- Windows: `start`
- WSL: `wslview` if present, otherwise `cmd.exe /c start` or `explorer.exe`. These open the Windows browser.

Detect WSL from `/proc/version`. Under WSL2, use localhost first, since localhost is forwarded by default. If a health check through localhost fails, fall back to the WSL VM's IP address and log why.

- [ ] Unit tests cover which command is chosen on each platform, with the platform and environment passed in
- [ ] `goodplan open --print-url` works where no browser is available

### 7. `s-server`: Local server, reused across opens
Depends on: `s-store`, `s-cli`

The server listens on 127.0.0.1 on a random free port. It writes `~/.goodplan/server.json` with its port, process ID, token and version. On the next `open`, the CLI health-checks that server and reuses it, or starts a new detached server.

It exposes REST endpoints for plans, progress, runs and transcripts, plus a server-sent events (SSE) stream for live updates. Every request needs the per-server token in the URL, so other local web pages can't use the server. The server keeps running after all tabs close.

- [ ] Two `goodplan open` calls in a row start exactly one server
- [ ] A `server.json` whose process is no longer running is replaced automatically
- [ ] A request without the token gets a 401

### 8. `s-ui-shell`: Dark-mode UI shell
Depends on: `s-server`

- Dark theme built from CSS variables.
- Fonts and other assets are bundled; no CDN.
- Markdown rendering for lists, tables and code.
- A view registry: the `plan` view now, with room for project and kanban views later.

The plan view shows the summary, context, diagrams, and steps with their dependencies and acceptance criteria.

- [ ] Works with no network connection
- [ ] A screenshot test shows tables, nested lists and code blocks rendering correctly

### 9. `s-diagrams`: Diagram renderer registry, Mermaid first
Depends on: `s-ui-shell`

Define a `DiagramRenderer` interface with a `type` and a `render(source, theme)` method that returns an SVG element. Register a Mermaid renderer that uses a custom dark theme and is loaded only when needed. A diagram with an unknown type shows its source text instead. Document how to add a renderer.

- [ ] A Mermaid diagram renders in the dark theme
- [ ] A plan with an unknown diagram type still renders and shows the diagram's source

### 10. `s-acp`: ACP client and agent registry
Depends on: `s-store`

- An ACP client over stdio, built on the official TypeScript SDK.
- Agents are configured in `~/.goodplan/config.json` and `.plans/goodplan.config.json`. Codex (via the `codex-acp` adapter) and Cursor (via the Cursor CLI's ACP mode) are built in; **verify Cursor's exact command in this step**. Any other agent can be added as `{command, args, env}`.
- Each step gets a fresh agent process and session, with the working directory set to the repo root.
- A configurable policy decides how to answer the agent's requests for permission to use tools.
- The prompt contains the plan context, the step, its acceptance criteria, and the success rule (the agent's last line must be `GOODPLAN_RESULT` JSON).

- [ ] Against the mock agent, these outcomes are all classified correctly: success, reported failure, missing result line (counts as failure), crash, and timeout
- [ ] Every session update from the agent is appended to the step's transcript JSONL

### 11. `s-runner`: Run queue
Depends on: `s-acp`, `s-server`

The server owns the queue. It takes the selected step IDs, orders them by their dependencies, and runs them one at a time.

When a step fails, the queue pauses and keeps the remaining steps. You can then retry the failed step, skip it, cancel the queue, or resume.

Queue state is saved, so if the server restarts, an interrupted run is reported as failed rather than lost. Progress is pushed to the browser over SSE.

- [ ] Running a batch of 3 where step 2 fails: step 1 succeeds, step 2 fails, and step 3 stays pending. Retrying step 2 then continues on to step 3.
- [ ] Closing every browser tab during a run has no effect on the run

### 12. `s-ui-run`: Run controls in the UI
Depends on: `s-runner`, `s-diagrams`

- A checkbox on each step to select it, an agent picker, and a Run button.
- A spinner on the step that is running.
- A checkmark on each step that explicitly succeeded.
- Failed steps shown in red, with Retry and Skip buttons.
- A queue bar that shows when the queue is paused.
- A transcript drawer that streams live output and loads saved transcripts.

Reopening the tab restores all of this from the server.

- [ ] Reloading the page mid-run shows the same running step and the live transcript
- [ ] Only steps with status `succeeded` show a checkmark

### 13. `s-tests`: Automated end-to-end tests
Depends on: `s-ui-run`

Playwright tests run against a real server and the mock ACP agent. Cases:
- a single run,
- a batch run,
- a failure, then a retry,
- closing and reopening the tab mid-run,
- restarting the server mid-run.

- [ ] All cases pass in CI on ubuntu, macOS and Windows

### 14. `s-smoke`: Editor and OS smoke tests
Depends on: `s-tests`, `s-launch`, `s-skills`

Write a manual checklist in `docs/smoke-test.md`. It covers running `/good-plan` and `/open-plan` from agents in Zed, Cursor and VS Code, on Windows, macOS, Linux and WSL. For WSL it covers opening the Windows browser, and localhost forwarding in both the default (NAT) and mirrored network modes.

Run the checklist with the real Codex and Cursor ACP agents and record the results in the doc.

- [ ] Every editor × OS combination is recorded as pass, as fail with a link to an issue, or as N/A with a reason

### 15. `s-docs`: README and config docs
Depends on: `s-smoke`

Document:
- how to install,
- the two skills,
- the plan format,
- agent config, including how to add a custom ACP agent,
- where state is stored,
- the fields reserved for projects and kanban.

- [ ] A new user can go from cloning the repo to running a step by following only the README

## Open items

- Confirm the command that starts Cursor's CLI in ACP mode (in `s-acp`).
