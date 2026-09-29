export function taskScheduledOnDate(task: { startDate?: string; dueDate?: string }, date: string): boolean {
  const start = task.startDate || task.dueDate || "";
  const end = task.dueDate || task.startDate || "";
  return Boolean(start && end && date >= start && date <= end);
}
