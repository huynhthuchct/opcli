export type ActivityEntry = { spentOn: string; hours: number; workPackageId: number; workPackageTitle: string };
export type ActivityDay = { date: string; hours: number; tasks: Array<{ id: number; title: string; hours: number }> };

const dateValue = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
const round = (value: number) => Math.round(value * 100) / 100;

export function periodRange(view: "week" | "month", anchor: string) {
  const date = new Date(`${anchor}T12:00:00`);
  if (view === "month") {
    const first = new Date(date.getFullYear(), date.getMonth(), 1);
    const last = new Date(date.getFullYear(), date.getMonth() + 1, 0);
    return { from: dateValue(first), to: dateValue(last), label: date.toLocaleDateString(undefined, { month: "long", year: "numeric" }) };
  }
  const day = date.getDay() || 7;
  const monday = new Date(date.getFullYear(), date.getMonth(), date.getDate() - day + 1);
  const sunday = new Date(date.getFullYear(), date.getMonth(), date.getDate() - day + 7);
  return { from: dateValue(monday), to: dateValue(sunday), label: `${monday.toLocaleDateString(undefined, { month: "short", day: "numeric" })} – ${sunday.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" })}` };
}

export function aggregateActivityEntries(entries: ActivityEntry[]) {
  const days = new Map<string, ActivityDay>();
  entries.forEach((entry) => {
    const day = days.get(entry.spentOn) || { date: entry.spentOn, hours: 0, tasks: [] };
    day.hours += Number(entry.hours || 0);
    const task = day.tasks.find((item) => item.id === entry.workPackageId);
    if (task) task.hours += Number(entry.hours || 0);
    else day.tasks.push({ id: entry.workPackageId, title: entry.workPackageTitle || `#${entry.workPackageId}`, hours: Number(entry.hours || 0) });
    days.set(entry.spentOn, day);
  });
  const byDay = [...days.values()].sort((a, b) => a.date.localeCompare(b.date)).map((day) => ({ ...day, hours: round(day.hours), tasks: day.tasks.map((task) => ({ ...task, hours: round(task.hours) })).sort((a, b) => b.hours - a.hours) }));
  const totalHours = round(byDay.reduce((sum, day) => sum + day.hours, 0));
  return { totalHours, entryCount: entries.length, loggedDays: byDay.length, averageHours: byDay.length ? round(totalHours / byDay.length) : 0, byDay };
}

