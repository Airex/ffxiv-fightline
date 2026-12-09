import { Injectable } from "@angular/core";
import { Subject } from "rxjs";

/**
 * The language of the game texts (abilities, jobs), kept in localStorage "lang". The toolbar
 * changes it; whatever draws game texts listens to `changed`. It knows nothing of the timeline,
 * so pages without one (home) do not load the timeline code.
 */
@Injectable({ providedIn: "root" })
export class LanguageService {
  private readonly changes = new Subject<string>();

  /** Emits the new code, synchronously, in `set`. */
  readonly changed = this.changes.asObservable();

  /** The code stored, "en" when there is none. */
  get current(): string {
    return localStorage.getItem("lang") || "en";
  }

  set(lang: string): void {
    localStorage.setItem("lang", lang);
    this.changes.next(lang);
  }
}
