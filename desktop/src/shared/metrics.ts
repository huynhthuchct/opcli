export interface TimeEntryLike {
  spentOn: string;
  hours: number;
  workPackageId: number;
  workPackageTitle: string;
}

export interface ActivitySummary {
  totalHours: number;
  byDay: Array<{ date: string; hours: number }>;
  byTask: Array<{ id: number; title: string; hours: number }>;
}

const round = (value: number) => Math.round(value * 100) / 100;

export function aggregateActivity(entries: TimeEntryLike[]): ActivitySummary {
  const days = new Map<string, number>();
  const tasks = new Map<number, { title: string; hours: number }>();
  for (const entry of entries) {
    days.set(entry.spentOn, (days.get(entry.spentOn) || 0) + entry.hours);
    const task = tasks.get(entry.workPackageId) || { title: entry.workPackageTitle || `#${entry.workPackageId}`, hours: 0 };
    task.hours += entry.hours;
    tasks.set(entry.workPackageId, task);
  }
  return {
    totalHours: round(entries.reduce((sum, entry) => sum + entry.hours, 0)),
    byDay: [...days.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([date, hours]) => ({ date, hours: round(hours) })),
    byTask: [...tasks.entries()].sort(([, a], [, b]) => b.hours - a.hours).map(([id, task]) => ({ id, title: task.title, hours: round(task.hours) })),
  };
}

export function recommendLogTime(expectedHours: number, loggedHours: number, workdayEndHour: number) {
  const hours = Math.max(0, round(expectedHours - loggedHours));
  return {
    hours,
    reason: hours > 0 ? "below-target" : "on-target",
    label: hours > 0 ? `You have ${hours}h left to log today` : "You're on target for today",
    workdayEndHour,
  } as const;
}

export function shouldRemind(enabled: boolean, loggedHours: number, expectedHours: number) {
  return enabled && loggedHours < expectedHours;
}

export function normalizePlannerBlock(block: { id: string; date: string; start: number; end: number; taskId?: number; title: string }) {
  const start = Math.max(0, Math.min(24 * 60 - 15, Math.round(block.start / 15) * 15));
  const end = Math.max(start + 15, Math.min(24 * 60, Math.round(block.end / 15) * 15));
  return { ...block, start, end };
}

export function paginate<T>(items: T[], requestedPage: number, pageSize: number) {
  const size = Math.max(1, Math.floor(pageSize));
  const pageCount = Math.max(1, Math.ceil(items.length / size));
  const page = Math.max(1, Math.min(pageCount, Math.floor(requestedPage) || 1));
  return { items: items.slice((page - 1) * size, page * size), page, pageCount, total: items.length };
}
