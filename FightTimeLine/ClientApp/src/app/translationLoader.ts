import { Injectable } from "@angular/core";
import { TranslateLoader, TranslationObject } from "@ngx-translate/core";
import { from, Observable } from "rxjs";

type TranslationModule = { default: TranslationObject };

/**
 * The texts of each language are part of the build: one chunk per language, with a hash of its
 * content in its name. A browser keeps a chunk for good and still gets the texts of a new
 * release at once. The JSON files the server sent before were kept for 30 days, so a release's
 * new texts showed as their keys until a hard refresh.
 */
export const TRANSLATIONS: Readonly<Record<string, () => Promise<TranslationModule>>> = {
  en: () => import("../assets/i18n/lang_en.json"),
  de: () => import("../assets/i18n/lang_de.json"),
  fr: () => import("../assets/i18n/lang_fr.json"),
  ja: () => import("../assets/i18n/lang_ja.json"),
  cn: () => import("../assets/i18n/lang_cn.json"),
};

/** The texts of a language; a language the site does not have fails, as a missing file did. */
export function loadTranslation(lang: string): Promise<TranslationObject> {
  const load = Object.prototype.hasOwnProperty.call(TRANSLATIONS, lang) ? TRANSLATIONS[lang] : undefined;
  if (!load) {
    return Promise.reject(new Error(`No translation for "${lang}"`));
  }
  return load().then((m) => m.default);
}

@Injectable()
export class BundledTranslateLoader implements TranslateLoader {
  getTranslation(lang: string): Observable<TranslationObject> {
    return from(loadTranslation(lang));
  }
}
