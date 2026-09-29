# Activity Calendar and Period Navigation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Make Activity show logged time by day in selectable weeks and months, with summaries and day-level Log time actions.

**Architecture:** Add pure date/grouping helpers under `desktop/src/shared`, extend the Activity IPC range request to use an anchor date, and replace the current static chart with a renderer calendar that re-renders when the period changes. Reuse the existing Log time modal with a prefilled `spentOn` date.

**Tech Stack:** Electron, TypeScript IPC, vanilla renderer JavaScript, Vitest, existing OpenProject time-entry API.

**Spec:** `docs/superpowers/specs/2026-09-28-activity-calendar-design.md`

## Global Constraints

- Week view is Monday through Sunday.
- Month view is a Monday-first seven-column calendar.
- Previous, Next, and Today never mutate the system date.
- Logging from a day opens the existing Log time flow with that day selected.
- API errors and empty periods are visible states, not silent failures.

## Review Focus

- Month boundaries and leap years must produce the correct visible range.
- Week navigation across month/year boundaries must preserve Monday-first ranges.
- Entries with multiple tasks on one day must aggregate independently by task.
- Empty periods must render a useful empty state and zero summary.
- Saving a day-level entry must refresh the selected period rather than reset to today.

### Task 1: Date ranges and activity aggregation

**Files:**
- Create: `desktop/src/shared/activity.ts`
- Create: `desktop/src/shared/activity.test.ts`
- Modify: `desktop/src/main.ts`

**Interfaces:**
- Produce `periodRange(view: "week" | "month", anchor: string): { from: string; to: string; label: string }`.
- Produce `aggregateActivityEntries(entries): { totalHours; entryCount; loggedDays; averageHours; byDay }`.

- [ ] Write failing tests for week/month ranges, leap-year month, grouping, and empty summary.
- [ ] Run the focused test and verify it fails for missing helpers.
- [ ] Implement helpers and update `data:activity` to accept `anchor` and return the selected range.
- [ ] Run focused tests and verify they pass.

### Task 2: Activity week/month calendar renderer

**Files:**
- Modify: `desktop/src/renderer/app.js`
- Modify: `desktop/src/renderer/table-overrides.css`

**Interfaces:**
- Consume the Task 1 range/entry response shape.
- Preserve `state.activityView`, add `state.activityAnchor`, and render `activityView()` from the selected period.

- [ ] Add period controls and summary cards.
- [ ] Add week columns and month calendar cells with per-day totals/task breakdowns.
- [ ] Add Previous, Next, Today, and mode-switch handlers.
- [ ] Render empty/error states without breaking navigation.

### Task 3: Day-level Log time action

**Files:**
- Modify: `desktop/src/renderer/app.js`

**Interfaces:**
- Consume day `YYYY-MM-DD` values from calendar actions.
- Reuse `openLogModal(taskId, spentOn)` and refresh the current Activity period after save.

- [ ] Update the modal signature to accept an optional date and select it without resetting the activity anchor.
- [ ] Add per-day `+ Log time` controls and wire task/date selection.
- [ ] Verify the current period remains selected after saving.

### Task 4: Verification

**Files:**
- No new production files.

- [ ] Run `node --check desktop/src/renderer/app.js`.
- [ ] Run `npm test`.
- [ ] Run `npm run desktop:build`.
- [ ] Smoke test Electron for week/month navigation, calendar totals, and day-level Log time.
