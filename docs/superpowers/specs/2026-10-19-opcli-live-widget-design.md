# opcli Live Desktop Widget Design

## Goal

Extend the existing opcli Electron desktop app with a compact, floating time-tracking window for macOS, with the same experience available on Windows. Users can keep multiple task timers running, review recorded time before sending it to OpenProject, and see weekly and monthly logged-time totals.

## User-approved decisions

- Use a draggable, always-on-top mini window that can expand into the full desktop app. Do not use a macOS Notification Center WidgetKit extension.
- Keep Electron and the existing OpenProject client as the cross-platform app and API integration.
- Provide **Overview** and **Live** tabs. Overview shows weekly and monthly logged time.
- Live has active task timers on the left and dynamic task search on the right. Dragging a search result into the active side creates a timer.
- Multiple task timers may run simultaneously.
- Each task timer has independent Start, Pause/Resume, End, and Comment controls.
- Pause and Resume are two states of the same toggle control. Record each transition. Each pause interval is an On hold interval; when resumed, close and persist that interval. If End is pressed while paused, close the open On hold interval at End.
- On hold intervals are excluded from tracked duration and are shown in the End review for that task.
- End calculates elapsed running time from Start to End, excluding all On hold intervals, and presents the resulting time entries for review. Nothing is sent to OpenProject until the user chooses Apply.
- Split reviewed duration across local calendar dates. The daily target is 8 hours, but it is a warning threshold, not a hard lock. When the aggregate of already logged time, pending Apply records, and active timer time for a date exceeds 8 hours, show a warning and require explicit confirmation to continue; allow the user to proceed after confirmation.
- Persist timer state, transitions, and pending Apply records locally so app restarts do not lose them. Failed Apply operations retain unsent records for retry.

## Scope

### In scope

- Add a compact widget-style window mode to the existing Electron desktop app, with expand/collapse behavior and always-on-top positioning.
- Add Overview and Live views optimized for the compact window, while preserving access to the full desktop app.
- Add task search, drag-to-start, concurrent task timers, pause interval history, End review, 8-hour warnings, and explicit Apply.
- Reuse existing authentication/configuration and OpenProject API methods for task lookup, time entry retrieval, and time logging.
- Save local timer sessions and pending Apply data alongside existing opcli desktop state.
- Keep window and renderer behavior compatible with macOS and Windows.

### Out of scope

- A native WidgetKit widget.
- Automatic time submission on End or when the 8-hour target is crossed.
- A server-side timer service or multi-device synchronization of local in-progress timers.
- Preventing concurrent timers or blocking time that exceeds 8 hours per day.

## Interaction design

### Floating window

- The mini window is draggable and remains above ordinary application windows while enabled.
- A clear expand/collapse control switches between compact widget and full app layouts.
- The existing tray/menu-bar entry point remains available to reopen the app.
- The compact layout prioritizes timer controls, daily total/target, and the two primary tabs.

### Overview

- Show total time logged this week and this month from OpenProject time entries.
- Refresh summaries using existing API data; show loading, empty, and error states.

### Live

- Left column: task timer cards with task ID/title, current state, elapsed running time, today's time, progress toward the 8-hour target, Comment, and Start/Pause/Resume/End actions.
- Right column: dynamic task search using the existing work-package search API. Search results can be dragged into the left column to create a timer.
- Keep concurrent timer state independent per task. An 8-hour warning never silently pauses or ends a timer.

### End and Apply

1. End records the end timestamp and calculates active duration by summing running intervals, excluding pauses.
2. Present On hold intervals for the task and a preview of time entries grouped by local calendar date. Allow the user to inspect and adjust the proposed entries before Apply.
3. Compare each affected date's logged, pending, and currently tracked totals with the 8-hour target. For any date over target, show the overage and require a confirmation to proceed; confirmation does not discard or cap time.
4. Apply explicitly submits the reviewed entries to OpenProject. Keep pending entries recoverable until each write is confirmed. On failure, show which entries succeeded and which remain pending, and prevent accidental duplicate submission on retry.

## Data and time rules

- Use persisted timestamps for timer transitions rather than increment-only counters, so elapsed duration remains correct across app suspension or restart.
- A timer session contains its task identity, start time, ordered state transitions, optional comment, end time, and Apply status.
- State transitions alternate between running and paused. Repeated Pause while paused or Resume while running must not create duplicate intervals.
- Active duration is the sum of running intervals. On hold duration is retained separately for display and excluded from proposed log time.
- Split active duration at local midnight boundaries into per-date proposals, then divide any per-task daily proposal above 8 hours into 8-hour-sized entries plus a remainder. The daily aggregate can still exceed 8 hours when multiple timers or existing entries contribute; warn and require confirmation, but allow the user to continue. Preserve sufficient precision for time-entry values and make any rounding visible/editable in the review.
- The 8-hour check is aggregate per local date across OpenProject logged entries, pending proposals, and active timer totals. Because timers may overlap, concurrent time can exceed the target; warn and request confirmation but do not block or silently deduplicate it.
- Store timezone context or offsets with transition timestamps and use the machine's local calendar when grouping dates, including daylight-saving transitions.

## Architecture

- Extend `desktop/src/main.ts` to manage floating/expanded window behavior and add narrowly scoped IPC for timer persistence, task search, time-entry review/submission, and daily totals.
- Extend `desktop/src/preload.cts` with typed, allowlisted methods. Keep credentials and OpenProject client access in Electron main.
- Extend `desktop/src/renderer/` with the compact Overview/Live interface, drag-and-drop interaction, timer controls, End review, and Apply status.
- Add pure shared timer/domain functions under `desktop/src/shared/` for transition validation, elapsed-time calculation, local-date splitting, and daily threshold assessment.
- Reuse `OpenProjectClient` and existing configuration/session storage. Do not introduce a backend service or a second OpenProject client.
- Persist active sessions and pending Apply entries in a versioned local file under `~/.opcli/`, with safe migration/default behavior when the file is absent or malformed.

## Error handling and recovery

- API failures are surfaced in the renderer without discarding timers or review data.
- Invalid or duplicate timer transitions are rejected by the shared domain layer and produce a visible, actionable message.
- Pending Apply state is updated per entry after OpenProject confirms a write. Retrying must submit only entries not yet confirmed.
- Search and summary failures leave the rest of the Live interface usable and offer retry.
- Window closing hides the app according to existing desktop behavior; quitting and relaunching restore active timer and pending Apply state.

## Acceptance criteria

- The compact window can be moved, kept above ordinary windows, expanded, and collapsed on macOS and Windows.
- Overview displays current week and month logged totals.
- Live task search updates dynamically, and dragging a task result into the active list creates a separate timer for that task.
- Multiple timers can run independently at the same time.
- Pause/Resume records each transition, and End displays every On hold interval while excluding those intervals from proposed log time.
- End splits active duration by local calendar date and shows editable pending entries without writing to OpenProject.
- Crossing 8 hours in aggregate for a date triggers a warning and confirmation, while allowing the user to continue.
- Apply writes reviewed entries to OpenProject; failures preserve unsent entries and retries do not duplicate confirmed writes.
- Active timers and pending Apply entries survive app restart.
- Existing desktop login/session handling remains in Electron main and is not exposed to renderer code.
