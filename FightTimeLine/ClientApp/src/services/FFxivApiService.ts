import { Injectable } from "@angular/core";
import { HttpClient, HttpParams } from "@angular/common/http";
import { Observable, of } from "rxjs";
import { catchError, map, tap } from "rxjs/operators";
import { SessionStorageService } from "./SessionStorageService";

export const XIVAPI_BASE_URL = "https://v2.xivapi.com/api";

const LANGUAGES = ["en", "de", "fr", "ja"] as const;

/**
 * Descriptions of an action or item in every language XIVAPI serves, as HTML
 * (line breaks as <br>, coloured words as spans); sanitize before showing. `Description` is English.
 */
export interface XivDescriptions {
  Description?: string;
  Description_en?: string;
  Description_de?: string;
  Description_fr?: string;
  Description_ja?: string;
}

interface XivSheetRow {
  fields?: Record<string, unknown>;
  transient?: Record<string, unknown>;
}

@Injectable({ providedIn: "root" })
export class FFXIVApiService {
  constructor(
    private http: HttpClient,
    private storage: SessionStorageService) {
  }

  /** Loads the descriptions of an action (default) or an item ("item") from XIVAPI v2. Emits null when it cannot. */
  public loadDescription(type: string, id: string | number): Observable<XivDescriptions | null> {
    // The version in the key keeps plain-text descriptions cached by older builds from being shown.
    const key = `xivapi3_${type}_${id}`;
    const cached = this.storage.getObject<XivDescriptions>(key);
    if (cached) {
      return of(cached);
    }

    const isItem = type === "item";
    const sheet = isItem ? "Item" : "Action";
    const descriptionFields = LANGUAGES.map(descriptionField).join(",");
    // Item descriptions are fields of the Item sheet; action descriptions live in the ActionTransient sheet.
    const params = isItem
      ? new HttpParams().set("fields", descriptionFields)
      : new HttpParams().set("fields", "Name").set("transient", descriptionFields);

    return this.http.get<XivSheetRow>(`${XIVAPI_BASE_URL}/sheet/${sheet}/${encodeURIComponent(String(id))}`, { params }).pipe(
      map(row => toDescriptions(isItem ? row.fields : row.transient)),
      tap(descriptions => this.storage.setObject(key, descriptions)),
      catchError(() => of(null))
    );
  }
}

/** Asks for the description as HTML: as plain text it loses its colours. XIVAPI keys the value by this text. */
function descriptionField(lang: string): string {
  return `Description@lang(${lang})@as(html)`;
}

function toDescriptions(source: Record<string, unknown> | undefined): XivDescriptions {
  const read = (lang: string) => {
    const value = source?.[descriptionField(lang)];
    return typeof value === "string" ? value : undefined;
  };
  return {
    Description: read("en"),
    Description_en: read("en"),
    Description_de: read("de"),
    Description_fr: read("fr"),
    Description_ja: read("ja"),
  };
}
