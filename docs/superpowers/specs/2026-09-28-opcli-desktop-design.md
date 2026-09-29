# opcli Desktop Design

## Goal

Build a small Electron desktop client for OpenProject time tracking. It must provide a login screen, task list and creation, weekly/monthly activity, progress visibility, log-time reminders/recommendations, and a personal drag-and-resize planner.

## Scope and decisions

- The desktop app lives in `opcli/desktop` and reuses the existing OpenProject client and config format from `opcli/src`.
- OpenProject remains the source of truth for users, tasks, time entries, projects, notifications, and task creation/logging.
- Planner blocks and reminder preferences are local-only data stored beside the existing opcli config in `~/.opcli/desktop.json`.
- Credentials and session are handled only in Electron's main process. The renderer communicates through a narrow preload API.
- Login supports URL, username, and password, calls `OpenProjectClient.login`, then persists the session using the existing `saveConfig` behavior.
- The first screen is login when there is no valid configured session; a failed or expired session returns to login with an actionable error.

## User flows

1. Login: enter OpenProject URL, username, password; submit; the app verifies `/api/v3/users/me`; on success open the dashboard.
2. Dashboard: show today's and current week's logged hours, expected hours, active tasks, progress, and a recommendation card for missing time.
3. Tasks: load all work packages, search/filter, open a task, log time with date/hours/comment, and create a task with project and description.
4. Activity: switch week/month; show daily hours and task breakdown from OpenProject time entries.
5. Planner: show the selected week in a workday time grid; create, drag, and resize local blocks; optionally attach a task.

## Architecture

- `desktop/src/main.ts`: BrowserWindow, IPC handlers, OpenProject client lifecycle, local planner persistence.
- `desktop/src/preload.ts`: context-isolated, typed-ish bridge exposed as `window.opcli`.
- `desktop/src/renderer/`: one small renderer application with view state, fetch actions, and CSS layout. No remote code or Node APIs.
- `desktop/src/shared/metrics.ts`: pure calculations for expected hours, activity aggregation, and recommendations; covered by Vitest.
- Existing `src/api/openproject.ts` and `src/config/store.ts` remain the integration boundary; no duplicate HTTP client.

## Error handling and safety

- API errors are caught in main and returned as `{ ok: false, error }`; renderer shows them in a visible banner.
- Log-time and task creation require explicit form submission; recommendations never write automatically.
- No password is sent through renderer IPC after login.
- Planner writes are local and recoverable through the JSON file.

## Acceptance criteria

- `npm run desktop:build` builds the existing CLI and the Electron desktop TypeScript without errors.
- `npm run desktop` opens a native Electron window with the login screen when no config/session exists.
- Successful login loads real OpenProject tasks and time entries.
- Task creation and time logging call the existing OpenProject API methods.
- Week/month activity, progress cards, reminder/recommendation, and planner drag/resize are usable without a backend server.
