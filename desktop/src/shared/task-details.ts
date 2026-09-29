export type LoggedEntry = { workPackageId: number; hours: number };

export function sumLoggedHours(entries: LoggedEntry[]): Record<number, number> {
  return entries.reduce<Record<number, number>>((totals, entry) => {
    totals[entry.workPackageId] = Math.round(((totals[entry.workPackageId] || 0) + Number(entry.hours || 0)) * 100) / 100;
    return totals;
  }, {});
}
