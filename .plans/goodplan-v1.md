# GoodPlan v1 — build plan

**Status:** draft, awaiting approval · **Created:** 2026-12-01 · **Updated:** 2026-12-05 (Svelte stack, tasks regrouped)

Build GoodPlan:

- a `/make-plan` skill that writes validated `.plan.json` files,
- a `/open-plan` skill that opens a plan in a fast, dark-mode browser UI served from localhost, with a colourful, live flowchart of the steps,
- a runner that executes selected steps one at a time, each in a fresh agent session over ACP (Agent Client Protocol), with Codex and Cursor built in and other ACP agents configurable.

> This build plan is markdown on purpose. Plans that GoodPlan itself creates will be `.plan.json`.

## Task sizing

Each task below is sized to fit in **one agent session of about 300k tokens of context**. That budget covers reading this plan and the existing code, writing the code and tests, and fixing failures. A fresh agent must be able to complete each task with only this plan and the repo as context.

## Decisions

- **Language:** TypeScript on Node 20+. The official ACP SDK is TypeScript, and Node runs everywhere, WSL included.
- **One command:** a `goodplan` binary, installed globally (`npm i -g goodplan`). Skills call `goodplan` directly, not `npx`, to avoid about a second of startup delay.
- **HTTP:** Hono, serving REST endpoints and server-sent events (SSE).
- **UI:** Svelte 5, using only the runes syntax (enforced by a lint rule). Svelte compiles to plain JavaScript with almost no runtime, so the UI is small and fast.
- **Build:** Vite. `vite dev` gives instant hot reload while developing the UI; `node --watch` restarts the server on save. `vite build` produces static assets that ship inside the npm package and work offline. The server keeps them in memory.
- **Step flowchart:** generated from each step's `dependsOn`, not written by the agent. It uses Svelte Flow for the interactive graph and ELK.js for auto-layout. Nodes are coloured by status (grey pending, blue pulsing running, green succeeded, red failed) and update live over SSE.
- **Free-form diagrams:** Mermaid with a colourful dark theme, loaded only when a plan has a `diagrams` entry. It sits behind a `DiagramRenderer` registry keyed by `diagram.type`, so other renderers can be added later without changing the plan format or the UI.
- **Maintainability boundaries:**
  - All ACP code stays in `src/acp`. The protocol is young, so changes to it should touch one module.
  - Svelte Flow and ELK.js stay behind one `StepGraph` component and one `layout(steps)` function, so either library can be replaced in one place.
- **Projects later:** a plan's `kind` is `"task"` in v1; `"project"` is reserved. `parentId` is reserved for linking a task to its project. The UI uses a view registry (`plan` view now, `kanban` later). Saved state is keyed by plan ID, not file path.
- **Runs live in the server, not the browser tab.** The browser is only a client over REST and SSE, so closing the tab doesn't stop a run.
- **When a step counts as successful:** the agent finishes normally (ACP stopReason `end_turn`) **and** its last line is a `GOODPLAN_RESULT` JSON line reporting success. Anything else counts as failure.

## Architecture

```mermaid
flowchart LR
  A[Agent in Zed / Cursor / VS Code] -- /make-plan --> CLI[goodplan CLI]
  CLI -- validate + save --> P[(.plans/*.plan.json)]
  A -- /open-plan --> CLI
  CLI -- start or reuse --> S[Hono server 127.0.0.1]
  CLI -- open --> B[Default browser: Svelte UI]
  B <-- REST + SSE --> S
  S --> R[Runner queue]
  R -- fresh session per step --> ACP[ACP agents: Codex, Cursor, custom]
  R --> ST[(.plans/.goodplan: progress, transcripts)]
```

## Layout

```
skills/make-plan/SKILL.md      skills/open-plan/SKILL.md
schema/plan.v1.schema.json
src/{cli,schema,store,server,launch,acp,runner}
web/            Svelte UI: views/, graph/ (StepGraph, layout), renderers/diagrams/, dark theme
test/           unit, mock ACP agent, Playwright e2e
.plans/         plans (committed)
.plans/.goodplan/   saved progress and transcripts (gitignored)
```

## Tasks

```mermaid
flowchart LR
  T1[1 Foundation] --> T2[2 State + CLI]
  T2 --> T3[3 Server + skills]
  T3 --> T4[4 UI shell]
  T4 --> T5[5 Step flowchart]
  T2 --> T6[6 ACP client]
  T3 --> T7[7 Run queue]
  T6 --> T7
  T5 --> T8[8 Run controls UI]
  T7 --> T8
  T8 --> T9[9 E2E tests]
  T9 --> T10[10 Smoke + docs]
```

Task 6 only needs task 2, so it can run in parallel with tasks 3–5.

### 1. `s-foundation`: Repo scaffold, plan schema and validator
Depends on: none

**Scaffold.** Set up `package.json` (with a `goodplan` bin), TypeScript, Vite with Svelte 5, Hono, vitest, eslint (including the Svelte runes-only rule) and prettier, and `.gitignore` (including `.plans/.goodplan/`). Add CI on ubuntu, macOS and Windows. Add `dev` scripts: `vite dev` for the UI and `node --watch` for the server.

**Schema.** The JSON Schema covers: `schemaVersion`, `id`, `kind`, `parentId`, `title`, `summary`, `context` (markdown), `diagrams[{id, type, source}]`, and `steps[{id, title, description, dependsOn, acceptance}]`.

The validator also checks what the schema can't:
- step IDs are unique and match `^s-[a-z0-9-]+$`,
- every `dependsOn` target exists,
- there are no dependency cycles,
- `kind: project` is rejected in v1 with a clear message.

Error messages must be clear enough for an agent to fix the plan in one retry.

- [ ] `npm ci && npm run build && npm test` passes on all three CI operating systems
- [ ] `goodplan --version` prints the version
- [ ] Valid example plans pass
- [ ] A test fixture for each type of error fails with a message naming the field and the step ID

### 2. `s-state-cli`: State store, CLI and browser launcher
Depends on: `s-foundation`

**State store.** Each plan's state lives under `.plans/.goodplan/<planId>/`:
- `progress.json`: each step's status (pending, running, succeeded or failed)
- `runs/<runId>.json`
- `transcripts/<stepId>/<attempt>.jsonl`

Writes are atomic (write a temp file, then rename). The plan file stays the source of truth for content. State is keyed by step ID, so editing a plan keeps its progress as long as step IDs don't change.

**CLI.** Commands:
- `goodplan validate <file|->`
- `goodplan save <file|->`: validate, then write `.plans/<id>.plan.json`
- `goodplan open <plan>`: make sure the server is running, then open the browser (the server itself is built in task 3; stub the start call here)
- `goodplan serve`
- `goodplan stop`

Exit codes and a `--json` output option make the CLI easy for agents to call.

**Browser launcher.** Open the default browser with:
- macOS: `open`
- Linux: `xdg-open`
- Windows: `start`
- WSL: `wslview` if present, otherwise `cmd.exe /c start` or `explorer.exe`. These open the Windows browser.

Detect WSL from `/proc/version`. Under WSL2, use localhost first, since localhost is forwarded by default. If a health check through localhost fails, fall back to the WSL VM's IP address and log why.

- [ ] A test shows that killing the process mid-write never leaves a corrupt `progress.json`
- [ ] Renaming a step's title keeps its progress; deleting a step leaves its state unused without crashing
- [ ] `save` refuses an invalid plan with exit code 2 and prints the errors
- [ ] `save` refuses to silently overwrite an existing plan that has a different `id`
- [ ] Unit tests cover which launch command is chosen on each platform, with the platform and environment passed in
- [ ] `goodplan open --print-url` works where no browser is available

### 3. `s-server-skills`: Local server and skills
Depends on: `s-state-cli`

**Server.** A Hono server listens on 127.0.0.1 on a random free port. It writes `~/.goodplan/server.json` with its port, process ID, token and version. On the next `open`, the CLI health-checks that server and reuses it, or starts a new detached server.

It exposes REST endpoints for plans, progress, runs and transcripts, plus an SSE stream for live updates. It serves the built UI assets from memory. Every request needs the per-server token in the URL, so other local web pages can't use the server. The server keeps running after all tabs close.

**Skills.** `skills/make-plan/SKILL.md` defines:
- the plan structure,
- how to choose stable step IDs,
- rules for acceptance criteria: observable, testable, and each step runnable by a fresh agent that has only the plan as context,
- the flow: draft the plan, run `goodplan save`, fix any errors, then open the plan.

`skills/open-plan/SKILL.md` runs `goodplan open`.

`goodplan install-skills [--claude|--cursor|--codex]` copies the skills to where each agent looks for them.

- [ ] Two `goodplan open` calls in a row start exactly one server
- [ ] A `server.json` whose process is no longer running is replaced automatically
- [ ] A request without the token gets a 401
- [ ] In Claude Code, `/make-plan <task>` saves a valid plan and opens it
- [ ] The installer can be run repeatedly without side effects and prints where it wrote files

### 4. `s-ui-shell`: Svelte UI shell and plan view
Depends on: `s-server-skills`

- Svelte 5 app built with Vite.
- Dark theme built from CSS variables, with a colourful status palette shared with the flowchart.
- Fonts and other assets are bundled; no CDN.
- Markdown rendering for lists, tables and code.
- A view registry: the `plan` view now, with room for project and kanban views later.
- A client that loads data over REST and subscribes to the SSE stream.

The plan view shows the summary, context, and steps with their dependencies and acceptance criteria. It leaves a slot for the flowchart built in task 5.

- [ ] Works with no network connection
- [ ] A screenshot test shows tables, nested lists and code blocks rendering correctly
- [ ] The UI's JavaScript bundle (excluding lazily loaded chunks) is under 150 KB gzipped

### 5. `s-flowchart`: Step flowchart and diagram renderers
Depends on: `s-ui-shell`

**Step flowchart.** A `StepGraph` component draws the plan's steps with Svelte Flow, using positions from a `layout(steps)` function built on ELK.js (left-to-right, edges from `dependsOn`). Nodes show the step title and are coloured by status: grey pending, blue pulsing running, green succeeded, red failed. Node colours update live from the SSE stream. Clicking a node scrolls to and highlights that step. Zoom and pan work; the graph fits the view on load.

**Diagram renderers.** Define a `DiagramRenderer` interface with a `type` and a `render(source, theme)` method that returns an SVG element. Register a Mermaid renderer that uses a colourful dark theme and is loaded only when a plan has a Mermaid diagram. A diagram with an unknown type shows its source text instead. Document how to add a renderer.

- [ ] A plan with 20 steps and branching dependencies lays out without overlapping nodes
- [ ] Changing a step's status on the server changes its node colour without a page reload
- [ ] A Mermaid diagram renders in the dark theme, and the Mermaid code isn't loaded for plans without one
- [ ] A plan with an unknown diagram type still renders and shows the diagram's source

### 6. `s-acp`: ACP client and agent registry
Depends on: `s-state-cli`

- An ACP client over stdio, built on the official TypeScript SDK. All ACP code stays in `src/acp`.
- Agents are configured in `~/.goodplan/config.json` and `.plans/goodplan.config.json`. Codex (via the `codex-acp` adapter) and Cursor (via the Cursor CLI's ACP mode) are built in; **verify Cursor's exact command in this task**. Any other agent can be added as `{command, args, env}`.
- Each step gets a fresh agent process and session, with the working directory set to the repo root.
- A configurable policy decides how to answer the agent's requests for permission to use tools.
- The prompt contains the plan context, the step, its acceptance criteria, and the success rule (the agent's last line must be `GOODPLAN_RESULT` JSON).
- A mock ACP agent for tests can be scripted to succeed, report failure, omit the result line, crash or hang.

- [ ] Against the mock agent, these outcomes are all classified correctly: success, reported failure, missing result line (counts as failure), crash, and timeout
- [ ] Every session update from the agent is appended to the step's transcript JSONL

### 7. `s-runner`: Run queue
Depends on: `s-acp`, `s-server-skills`

The server owns the queue. It takes the selected step IDs, orders them by their dependencies, and runs them one at a time.

When a step fails, the queue pauses and keeps the remaining steps. You can then retry the failed step, skip it, cancel the queue, or resume. These actions are REST endpoints.

Queue state is saved, so if the server restarts, an interrupted run is reported as failed rather than lost. Progress is pushed to the browser over SSE.

- [ ] Running a batch of 3 where step 2 fails: step 1 succeeds, step 2 fails, and step 3 stays pending. Retrying step 2 then continues on to step 3.
- [ ] Closing every browser tab during a run has no effect on the run

### 8. `s-ui-run`: Run controls in the UI
Depends on: `s-flowchart`, `s-runner`

- A checkbox on each step to select it (in the step list and on graph nodes), an agent picker, and a Run button.
- A spinner on the step that is running, and a pulsing node in the flowchart.
- A checkmark on each step that explicitly succeeded.
- Failed steps shown in red, with Retry and Skip buttons.
- A queue bar that shows when the queue is paused.
- A transcript drawer that streams live output and loads saved transcripts.

Reopening the tab restores all of this from the server.

- [ ] Reloading the page mid-run shows the same running step and the live transcript
- [ ] Only steps with status `succeeded` show a checkmark

### 9. `s-e2e`: Automated end-to-end tests
Depends on: `s-ui-run`

Playwright tests run against a real server and the mock ACP agent. Cases:
- a single run,
- a batch run,
- a failure, then a retry,
- closing and reopening the tab mid-run,
- restarting the server mid-run.

- [ ] All cases pass in CI on ubuntu, macOS and Windows

### 10. `s-smoke-docs`: Smoke tests and docs
Depends on: `s-e2e`

**Smoke tests.** Write a manual checklist in `docs/smoke-test.md`. It covers running `/make-plan` and `/open-plan` from agents in Zed, Cursor and VS Code, on Windows, macOS, Linux and WSL. For WSL it covers opening the Windows browser, and localhost forwarding in both the default (NAT) and mirrored network modes. Run the checklist with the real Codex and Cursor ACP agents and record the results in the doc.

**Docs.** Update the README to document:
- how to install,
- the two skills,
- the plan format,
- agent config, including how to add a custom ACP agent,
- where state is stored,
- the fields reserved for projects and kanban,
- how to develop GoodPlan (hot reload, tests).

- [ ] Every editor × OS combination is recorded as pass, as fail with a link to an issue, or as N/A with a reason
- [ ] A new user can go from cloning the repo to running a step by following only the README

## Open items

- Confirm the command that starts Cursor's CLI in ACP mode (in `s-acp`).
