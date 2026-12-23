import partyData from "./data/partyStatuses.json";
import type { RawStatus } from "./model";

/*
  The game's status icons: files of the site's own, that tools/rotation-data/icons.mjs keeps in
  sync with the statuses of the data files.
*/

const FOLDER = "/assets/images/statuses";

/** The file of a game icon id: 213245 is /assets/images/statuses/213245.webp. */
export function iconFile(icon: number): string {
  return `${FOLDER}/${String(icon).padStart(6, "0")}.webp`;
}

/**
 * The icon of a status with this many stacks. One that stacks has a picture for each count, the
 * number drawn in it, one id after the other; any other has the same picture always. Undefined for
 * a status without an icon in the data.
 */
export function statusIcon(status: Pick<RawStatus, "icon" | "maxStacks">, count: number): string | undefined {
  if (!status.icon) {
    return undefined;
  }
  return iconFile(status.maxStacks <= 1 || count <= 0 ? status.icon : status.icon + Math.min(count, status.maxStacks) - 1);
}

const PARTY = new Map((partyData as RawStatus[]).map((s) => [s.id, s]));

/** The icon of the status a buff of the catalogue puts on the player (`PartyBuffDef.status`), by its id. */
export function partyStatusIcon(status: number): string | undefined {
  const found = PARTY.get(status);
  return found && statusIcon(found, 0);
}
