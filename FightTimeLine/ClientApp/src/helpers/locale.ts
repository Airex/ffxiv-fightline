/** Maps the app's language codes (as used by the language menu and ngx-translate) to BCP 47 locales for Intl. */
const LOCALES: Record<string, string> = { en: "en", de: "de", fr: "fr", ja: "ja", jp: "ja", cn: "zh-CN" };

export function localeFor(lang: string | undefined): string {
  return LOCALES[(lang || "en").toLowerCase()] || "en";
}
