export type TimeEntrySummary = { spentOn: string; hours: number };

function dateKey(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function startOfWeek(date: Date) {
  const start = new Date(date);
  const day = start.getDay() || 7;
  start.setDate(start.getDate() - day + 1);
  start.setHours(0, 0, 0, 0);
  return start;
}

export function shouldRemindMissingLogtime(now: Date, entries: TimeEntrySummary[], lastReminderDate: string | null, cutoffHour = 17) {
  const today = dateKey(now);
  const total = entries.filter((entry) => entry.spentOn === today).reduce((sum, entry) => sum + Number(entry.hours || 0), 0);
  return now.getHours() >= cutoffHour && total <= 0 && lastReminderDate !== today;
}

export function weeklySummary(entries: TimeEntrySummary[], anchor = new Date(), targetHours = 40) {
  const fromDate = startOfWeek(anchor);
  const toDate = new Date(fromDate);
  toDate.setDate(toDate.getDate() + 6);
  const from = dateKey(fromDate);
  const to = dateKey(toDate);
  const included = entries.filter((entry) => entry.spentOn >= from && entry.spentOn <= to);
  const totalHours = Math.round(included.reduce((sum, entry) => sum + Number(entry.hours || 0), 0) * 100) / 100;
  const loggedDays = new Set(included.map((entry) => entry.spentOn)).size;
  return { from, to, totalHours, loggedDays, targetHours, remainingHours: Math.max(0, Math.round((targetHours - totalHours) * 100) / 100) };
}

export function formatWeeklySummary(summary: ReturnType<typeof weeklySummary>) {
  return `Week ${summary.from} → ${summary.to}: ${summary.totalHours}h logged / ${summary.targetHours}h target (${summary.loggedDays} days)`;
}
