# Activity Calendar and Period Navigation

## Goal

Turn the Electron Activity view into a period-aware time calendar. Users can inspect logged time by day for different weeks and months, see a period summary, and start a time entry directly from a selected day.

## Behavior

- Week mode shows Monday through Sunday for the selected week.
- Month mode shows a Monday-first calendar grid for the selected month, including leading/trailing days needed to complete the grid.
- Previous, next, and Today controls change the selected period without changing the current system date.
- Each day shows total logged hours and task names with hours when entries exist.
- Each day has an Add log action that opens the existing Log time modal with the selected date prefilled.
- Saving a log refreshes the current Activity period and summary.
- The summary shows total hours, number of entries, days with logged time, and average hours per logged day.
- API errors show an inline error notice; an empty period shows an explicit empty state.

## Data flow

The renderer stores `activityView` (`week` or `month`) and an `activityAnchor` date. The Activity IPC request receives both and returns the calculated `from`, `to`, and entries for that period. The renderer groups entries by `spentOn` and then by work package for each day. Existing OpenProject time-entry creation is reused for day-level logging.

## UI structure

- Activity header: mode switch, period label, Previous, Today, Next.
- Summary cards: total logged, entry count, logged days, average per logged day.
- Week: seven day columns with totals, task breakdown, and Add log button.
- Month: seven-column calendar grid with day number, total, task chips, and Add log button.
- The current day is visually marked; days outside the selected month are muted.

## Testing

Add pure helper tests for week/month range calculation, grouping entries by day/task, and summary calculations. Verify the renderer build, full test suite, and Electron smoke behavior for period navigation and opening Log time with a selected date.
