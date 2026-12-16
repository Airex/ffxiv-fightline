import { HttpClient, HttpErrorResponse } from "@angular/common/http";
import { Injectable } from "@angular/core";
import { firstValueFrom } from "rxjs";
import type { GearSheet } from "../core/GearSet";
import { FFLOGS_HEADERS } from "./FFLogsAuthService";

/** Where our server gives the gear sets of xivgear.app. The browser never calls xivgear itself. */
export const XIVGEAR_SHEET = "/api/xivgear/sheet";

/**
 * Why there is no sheet. `notFound` also stands for a fault at xivgear, which answers both the same
 * way; `unavailable` is everything else.
 */
export type GearFailure = "notFound" | "rateLimited" | "unavailable";

export class GearError extends Error {
  constructor(readonly reason: GearFailure) {
    super(`No gear sheet: ${reason}`);
    this.name = "GearError";
  }
}

/** Gear sets of xivgear.app, through our server. Nothing is kept in the browser's storage. */
@Injectable({ providedIn: "root" })
export class XivGearService {
  constructor(private http: HttpClient) {}

  /** The sets of a sheet; with `party`, their main stat and HP have the 5% of a full party in them. */
  async sheet(page: string, party: boolean): Promise<GearSheet> {
    let sheet: GearSheet;
    try {
      // (the header the server asks of every call of the page, the FFLogs ones first)
      sheet = await firstValueFrom(this.http.get<GearSheet>(XIVGEAR_SHEET, { headers: FFLOGS_HEADERS, params: { page, party } }));
    } catch (error) {
      throw new GearError(reasonOf(error));
    }
    if (!Array.isArray(sheet?.sets)) {
      throw new GearError("unavailable");
    }
    return sheet;
  }
}

function reasonOf(error: unknown): GearFailure {
  const reason = error instanceof HttpErrorResponse ? (error.error as { error?: unknown } | null)?.error : undefined;
  return reason === "notFound" || reason === "rateLimited" ? reason : "unavailable";
}
