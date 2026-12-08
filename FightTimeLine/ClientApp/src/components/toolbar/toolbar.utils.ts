export interface ToolbarLanguage {
  code: string;
  /** Short label shown on the button. */
  short: string;
  /** The language's name in that language, shown in the menu. */
  name: string;
}

export const TOOLBAR_LANGUAGES: ToolbarLanguage[] = [
  { code: "en", short: "EN", name: "English" },
  { code: "de", short: "DE", name: "Deutsch" },
  { code: "fr", short: "FR", name: "Français" },
  { code: "ja", short: "JP", name: "日本語" },
  { code: "cn", short: "CN", name: "中文" },
];

/** The newest date in changeNotes.ts ("d.m.yyyy"), or null if there are none. */
export function latestChangeDate(notes: { date: string }[]): Date | null {
  const dates = notes
    .map(n => n.date.split(".").map(Number))
    .filter(p => p.length === 3 && p.every(v => !isNaN(v)))
    .map(([d, m, y]) => new Date(y, m - 1, d));
  return dates.length ? new Date(Math.max(...dates.map(d => d.getTime()))) : null;
}

export function initialsOf(name: string | null | undefined): string {
  const parts = (name || "").trim().split(/[\s._-]+/).filter(Boolean);
  if (!parts.length) {
    return "?";
  }
  return (parts[0][0] + (parts.length > 1 ? parts[1][0] : "")).toUpperCase();
}
