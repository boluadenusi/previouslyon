const DAY = 86_400_000;

export function fmtDate(iso: string): string {
  return new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
}

/** Calendar days (UTC), so last night's 20:00 game is "1 day ago", not "today". */
export function daysSince(iso: string, now: Date = new Date()): number {
  return Math.max(0, Math.floor(now.getTime() / DAY) - Math.floor(Date.parse(iso) / DAY));
}

export function plural(n: number, word: string): string {
  return `${n.toLocaleString("en-GB")} ${word}${n === 1 ? "" : "s"}`;
}

/** "domestic cups" -> "Domestic cups": sentence case for labels that come from data. */
export const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** The question without its leading "Last time", for under a "the last time" label. */
export function headline(question: string): string {
  return question.replace(/^last time\s+/i, "");
}

/** "1,412 days ago" under a year-ish, "3 years ago" beyond. */
export function ago(days: number): string {
  if (days === 0) return "today";
  if (days < 730) return `${plural(days, "day")} ago`;
  return `${Math.floor(days / 365.25)} years ago`;
}
