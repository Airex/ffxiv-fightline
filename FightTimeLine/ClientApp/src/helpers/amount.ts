/**
 * Reads a whole number typed by a person: `120000`, `120,000`, `120.000`, `120 000`,
 * `300k`, `1.5k`, `1,5k`, `2m`. Commas, dots and spaces between groups of three digits
 * are thousands separators; with `k` (thousand) or `m` (million) a comma or a dot is the
 * decimal mark. The result is rounded to a whole number.
 * @returns the number; null for an empty text; NaN for a text that is not a number
 */
export function parseAmount(text: string | null | undefined): number | null {
  const s = (text ?? "").replace(/[\s  ']/g, "").toLowerCase();
  if (!s) {
    return null;
  }
  const short = /^(\d+(?:[.,]\d+)?)([km])$/.exec(s);
  if (short) {
    const value = Number(short[1].replace(",", "."));
    return Math.round(value * (short[2] === "k" ? 1_000 : 1_000_000));
  }
  if (/^\d+$/.test(s) || /^\d{1,3}(,\d{3})+$/.test(s) || /^\d{1,3}(\.\d{3})+$/.test(s)) {
    return Number(s.replace(/[.,]/g, ""));
  }
  return NaN;
}

/** A whole number as the person's language writes it: 120,000 / 120.000 / 120 000. */
export function formatAmount(value: number | null | undefined, locale: string): string {
  return value === null || value === undefined || Number.isNaN(value)
    ? ""
    : new Intl.NumberFormat(locale, { maximumFractionDigits: 0 }).format(value);
}
