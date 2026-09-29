export function parseTaskIdFromBranch(branch: string): number | null {
  const match = /^op-(\d+)$/.exec(branch.trim());
  return match ? Number(match[1]) : null;
}

export function secondsBetween(start: string, end = new Date().toISOString()): number {
  return Math.max(0, Math.floor((Date.parse(end) - Date.parse(start)) / 1000));
}

export function formatTrackedDuration(seconds: number): string {
  const minutes = Math.max(0, Math.floor(seconds / 60));
  const hours = Math.floor(minutes / 60);
  return hours ? `${hours}h ${minutes % 60}m` : `${minutes}m`;
}
