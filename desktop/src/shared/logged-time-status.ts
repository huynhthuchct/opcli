export type LoggedTimeStatus = "red" | "yellow" | "green";

export function loggedTimeStatus(hours: number): LoggedTimeStatus {
  if (!Number.isFinite(hours) || hours <= 0) return "red";
  return hours < 8 ? "yellow" : "green";
}
