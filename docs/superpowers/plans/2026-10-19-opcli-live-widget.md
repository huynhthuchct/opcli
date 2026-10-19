# opcli Live Desktop Widget Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Extend opcli's Electron desktop app with an always-on-top compact widget for concurrent OpenProject timers, reviewable time entries, and weekly/monthly summaries on macOS and Windows.

**Architecture:** Keep Electron main as the owner of OpenProject access, timer transition validation, and local persistence. Add pure timer calculations and a versioned timer store, expose narrow IPC through preload, then build the compact/full window mode and renderer flows on those interfaces.

**Tech Stack:** Electron 38, TypeScript, vanilla HTML/CSS/DOM, existing `OpenProjectClient`, existing Vitest setup.

**Spec:** `docs/superpowers/specs/2026-10-19-opcli-live-widget-design.md`

## Global Constraints

- Use a draggable, always-on-top mini window that can expand into the full desktop app; support macOS and Windows.
- Overview shows logged time for the current week and month.
- Live has task timers on the left and dynamic task search on the right; dragging a result to the left creates a timer.
- Multiple independent task timers may run simultaneously.
- Each timer supports Start, Pause/Resume, End, and Comment. Persist every state transition.
- Exclude On hold intervals from tracked duration and display them in the End review.
- Split active duration by local calendar date and divide any per-task daily proposal above 8 hours into 8-hour-sized entries plus a remainder.
- Treat 8 hours/day as a warning requiring explicit confirmation, never as a timer or Apply lock.
- Persist active timers and pending Apply entries locally; retain unsent entries after failures and do not resubmit confirmed entries.
- Keep OpenProject credentials and API access in Electron main; renderer uses only allowlisted preload methods.

## Review Focus

- State transitions at the same timestamp, repeated Pause/Resume, and ending while paused must not create negative or duplicate running/On hold intervals. Owner: Task 1 timer domain and Task 2 IPC validation.
- Splitting across local midnight and daylight-saving changes must preserve the active duration while assigning hours to the correct local dates. Owner: Task 1 date-splitting domain.
- Concurrent timers and existing/pending entries can exceed 8 hours; warning confirmation must allow the time and must not silently pause, cap, or deduplicate it. Owner: Tasks 2 and 4.
- If Apply has an uncertain network outcome, the UI must not blindly retry a write that may have succeeded. Keep it in a needs-reconciliation state until the user can verify it. Owner: Task 2 API submission and Task 4 review UI.
- Restart while timers are running or entries are pending must restore the original session timestamps and statuses. Owner: Tasks 1 and 2.

---

### Task 1: Timer domain and durable local state

**Files:**
- Create: `desktop/src/shared/live-timer.ts`
- Create: `desktop/src/shared/live-timer-store.ts`

**Interfaces:**
- Produces `TimerStatus = "running" | "paused" | "ended"`, `TimerTransition`, `LiveTimer`, and `TimeEntryProposal` types.
- Produces `transitionTimer(timer, action, at): LiveTimer`, rejecting duplicate or invalid actions.
- Produces `summarizeTimer(timer, now, timeZone): { activeSeconds: number; holds: Array<{ start: string; end: string | null; seconds: number }>; proposals: TimeEntryProposal[] }`.
- Produces `assessDailyLimit(input: { loggedHours: number; existingPendingHours: number; activeHours: number; endingProposalHours: number }): { totalHours: number; overLimit: boolean; overBy: number }` using an 8-hour target. `endingProposalHours` is zero after those proposals have been saved as pending, preventing double counting.
- Produces a versioned local-store API for reading/writing active timers and proposals, with safe defaults for missing or malformed files.

- [ ] Add `live-timer.ts` domain types and transition functions. Store UTC ISO timestamps for transitions and preserve `Intl` timezone identity for calendar grouping.
- [ ] Calculate running intervals as Start-to-Pause and Resume-to-next-transition. Calculate each On hold interval as Pause-to-Resume or Pause-to-End; exclude holds from proposals.
- [ ] Split active duration at local midnight in the saved timezone, then split each task/date proposal into entries of at most 8 hours plus a remainder. Keep rounding to 2 decimal hours explicit in the summary.
- [ ] Add `live-timer-store.ts` with schema version `1`, atomic file replacement, stable proposal IDs, and per-proposal `pending | applying | applied | needs-reconciliation` status.
- [ ] Review the state transitions, midnight/DST splitting, daily limit calculations, and store recovery paths against the spec before connecting them to IPC.

### Task 2: Main-process IPC and OpenProject operations

**Files:**
- Modify: `desktop/src/main.ts`
- Modify: `desktop/src/preload.cts`
- Modify: `desktop/tsconfig.json` if new shared declarations require inclusion

**Interfaces:**
- Consumes Task 1 `transitionTimer`, `summarizeTimer`, `assessDailyLimit`, and the versioned store.
- Produces `window.opcli.liveState(): Promise<Result<LiveState>>` for timers, pending proposals, and daily logged totals.
- Produces `window.opcli.searchLiveTasks(query: string): Promise<Result<WorkPackage[]>>` using `OpenProjectClient.listWorkPackages({ assignee: "all", search: query })`.
- Produces `window.opcli.transitionLiveTimer(input: { task: Pick<WorkPackage, "id" | "subject">; action: "start" | "pause" | "resume" | "end" | "comment"; timerId?: string; at?: string; comment?: string }): Promise<Result<LiveState>>`.
- Produces `window.opcli.updateLiveProposals(proposals: TimeEntryProposal[]): Promise<Result<LiveState>>` and `window.opcli.applyLiveProposals(input: { proposalIds: string[]; confirmOverLimit: boolean }): Promise<Result<ApplyResult>>`.
- Produces `window.opcli.liveOverview(): Promise<Result<{ weekHours: number; monthHours: number }>>` from existing time-entry API calls.

- [ ] Add IPC handlers for state load, task search, timer transitions, proposal edits, Apply, and weekly/monthly totals. Validate task IDs, transition actions, dates, hours, and proposal ownership in main.
- [ ] On End, persist the ended session and proposals before returning them; include current logged entries, pending proposals, and active timer projections in per-date limit assessments.
- [ ] On Apply, require explicit confirmation for any over-limit date. Persist `applying` before each OpenProject write, mark each confirmed entry `applied`, and mark ambiguous transport outcomes `needs-reconciliation` so retry cannot duplicate blindly.
- [ ] Keep OpenProject failures in the existing `{ ok: false, error }` IPC result shape and preserve local state on all errors.
- [ ] Add preload methods with exact argument/result types and keep raw config/session values out of the renderer API.
- [ ] Manually inspect IPC handlers for validation and ensure existing desktop IPC behavior remains unchanged.

### Task 3: Floating compact and expanded window modes

**Files:**
- Modify: `desktop/src/main.ts`
- Modify: `desktop/src/preload.cts`
- Modify: `desktop/src/renderer/index.html`
- Modify: `desktop/src/renderer/styles.css`

**Interfaces:**
- Consumes existing `createWindow`, `showMainWindow`, and the renderer shell.
- Produces `window.opcli.setWindowMode(mode: "compact" | "expanded" | "toggle"): Promise<Result<{ mode: "compact" | "expanded"; alwaysOnTop: boolean }>>`.
- Compact target size: 980×700; expanded target size: 1440×920. Minimum compact size: 820×560.

- [ ] Add compact/expanded window state in main, with always-on-top enabled for the compact mode, resizable bounds, and a single window reused when switching modes.
- [ ] Add a custom draggable title region and no-drag control regions that behave consistently on macOS and Windows. Preserve existing close-to-hide behavior and tray reopen behavior.
- [ ] Add a compact shell class and responsive two-column Live layout; add expand/collapse and always-on-top controls.
- [ ] Persist window mode locally and restore it at startup. Ensure controls remain reachable at the minimum compact size.

### Task 4: Live timer and Apply review interface

**Files:**
- Modify: `desktop/src/renderer/app.js`
- Modify: `desktop/src/renderer/styles.css`
- Modify: `desktop/src/renderer/index.html`
- Modify: `desktop/src/preload.cts` only if Task 2 interface integration reveals a missing typed method

**Interfaces:**
- Consumes Task 2 `liveState`, `searchLiveTasks`, `transitionLiveTimer`, `updateLiveProposals`, and `applyLiveProposals`.
- Consumes Task 3 `setWindowMode`.
- Produces the user-facing Live flow and a review modal/panel keyed by stable proposal IDs.

- [ ] Add Overview/Live tab navigation while retaining the existing full-app views behind expanded mode.
- [ ] Implement dynamic task search with debouncing, loading/error/empty states, and draggable task results. Dropping a result into the left column starts a new independent timer.
- [ ] Render each timer's state, elapsed active time, today's total/8-hour progress, Comment, and Start/Pause/Resume/End control. Poll or tick elapsed display locally without losing persisted timestamps.
- [ ] On End, show every On hold interval and editable proposed entries grouped by local date. Show over-limit detail and require confirmation before Apply while allowing explicit override.
- [ ] Implement Apply status for pending, applying, applied, and needs-reconciliation entries. For needs-reconciliation, require the user to mark the entry as already logged or explicitly authorize a retry after checking OpenProject. Do not auto-submit on End, on timer threshold, or on app restart.
- [ ] Keep a dropped task's timer and all pending entries visible after API errors and renderer rerenders.

### Task 5: Overview totals, startup recovery, and user documentation

**Files:**
- Modify: `desktop/src/renderer/app.js`
- Modify: `desktop/src/renderer/styles.css`
- Modify: `desktop/src/main.ts` only if startup recovery requires a main-process event
- Modify: `README.md`

**Interfaces:**
- Consumes Task 2 `liveOverview` and startup `liveState`.
- Produces Overview week/month cards and documented launch/usage behavior.

- [ ] Show current week and month logged hours in Overview, with loading, empty, stale-data, and retry states.
- [ ] Restore active timers and pending Apply proposals on app startup and recompute elapsed display from persisted timestamps.
- [ ] Document compact/full mode, concurrent timers, Pause/Resume and On hold, End review, 8-hour confirmation, Apply/retry behavior, and macOS/Windows source-run commands in `README.md`.
- [ ] Perform a final static review against every acceptance criterion in the spec and inspect the diff for credentials, unrelated changes, and renderer access to Node/Electron APIs.

## Execution Notes

- Execute tasks sequentially because each task consumes typed interfaces from the prior task. Use one fresh implementer subagent per task and a fresh task reviewer after each task.
- Keep changes scoped to `desktop/` and the desktop README section. Do not add an external backend or a new API client.
- Do not run a test suite or build command unless the user explicitly asks for verification; include implementation evidence and static review notes in each task report.
- For Apply transport errors where server success is uncertain, retain `needs-reconciliation` and require user review before any retry.
