export function todayDateValue(date = new Date()): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

export function applyDateAutofill(value: string, enabled: boolean, today: string): string {
  return enabled && !value ? today : value;
}
