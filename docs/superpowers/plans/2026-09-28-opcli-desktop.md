# opcli Desktop Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Add a small Electron desktop UI with OpenProject login, task/time tracking, activity analytics, reminders, and a local planner.

**Architecture:** Keep all OpenProject API and credential handling in Electron's main process by reusing `OpenProjectClient` and `config/store`. Expose only safe IPC actions through preload and render a single-page dashboard with local planner state.

**Tech Stack:** Electron, TypeScript, vanilla HTML/CSS/DOM, Vitest, existing opcli TypeScript client.

**Spec:** `docs/superpowers/specs/2026-09-28-opcli-desktop-design.md`

## Global Constraints

- The first screen must be a login screen when there is no valid configured session.
- The renderer must never receive password/session values.
- OpenProject is the source of truth for task/time data; planner/reminder settings are local-only.
- `npm run desktop:build` must compile both the existing CLI and desktop app.

## Review Focus

- Invalid credentials or expired sessions return to login with a visible message.
- Empty task/time API responses render a useful empty state rather than breaking the dashboard.
- Date boundaries for week/month activity are inclusive and use local dates.
- Planner drag/resize never creates negative or inverted time ranges.
- Log time and task creation errors are shown without losing the current view.

### Task 1: Desktop scaffold and safe authentication

**Files:**
- Create: `desktop/package.json`, `desktop/tsconfig.json`, `desktop/src/main.ts`, `desktop/src/preload.ts`
- Create: `desktop/src/renderer/index.html`, `desktop/src/renderer/styles.css`, `desktop/src/renderer/app.js`
- Modify: `package.json` (desktop scripts)
- Test: `desktop/src/shared/metrics.test.ts`

**Interfaces:**
- Produces preload methods `authStatus`, `login`, `logout`, `dashboard`, `listTasks`, `listProjects`, `logTime`, `createTask`, `plannerLoad`, `plannerSave`.

- [ ] Add the minimal pure metrics test and run Vitest red.
- [ ] Add Electron main/preload scaffold and login IPC using `OpenProjectClient.login`, `loadConfig`, and `saveConfig`.
- [ ] Add renderer login view and authenticated shell; keep password/session out of renderer state.
- [ ] Add desktop npm scripts and dependencies.
- [ ] Run the CLI and desktop TypeScript builds.

### Task 2: Dashboard, tasks, activity, and write actions

**Files:**
- Modify: `desktop/src/main.ts`, `desktop/src/preload.ts`
- Modify: `desktop/src/renderer/app.js`, `desktop/src/renderer/index.html`, `desktop/src/renderer/styles.css`
- Modify: `desktop/src/shared/metrics.ts`, `desktop/src/shared/metrics.test.ts`

**Interfaces:**
- Consumes the IPC methods from Task 1.
- Produces dashboard cards, task table, activity week/month switcher, task creation modal, and log-time form.

- [ ] Add failing tests for activity aggregation and recommendation calculation.
- [ ] Implement main-process data aggregation and write handlers.
- [ ] Implement dashboard/task/activity views and error/empty states.
- [ ] Run the full existing CLI tests plus desktop tests and builds.

### Task 3: Planner and reminders

**Files:**
- Modify: `desktop/src/main.ts`, `desktop/src/preload.ts`
- Modify: `desktop/src/renderer/app.js`, `desktop/src/renderer/index.html`, `desktop/src/renderer/styles.css`
- Modify: `desktop/src/shared/metrics.ts`, `desktop/src/shared/metrics.test.ts`

**Interfaces:**
- Consumes tasks and metrics from earlier tasks.
- Produces local planner persistence, drag/resize handlers, and reminder/recommendation panel.

- [ ] Add failing tests for planner normalization and reminder threshold behavior.
- [ ] Implement local JSON persistence and planner event handling.
- [ ] Add planner week grid, draggable/resizable blocks, and reminder settings.
- [ ] Run final tests/build and verify the packaged window entry points.

### Task 4: Verification and handoff

- [ ] Run `npm test` in the existing opcli project.
- [ ] Run `npm run desktop:build`.
- [ ] Inspect git diff and verify no credentials or generated `node_modules` are staged.
- [ ] Document run commands and login behavior in `README.md`.
