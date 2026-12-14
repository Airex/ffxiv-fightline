import { marker } from "@biesbjerg/ngx-translate-extract-marker";
import type { DialogService } from "../services/DialogService";

/*
 * The ask before a link with data of a report that is not public on FFLogs is shared. The plan
 * pages and the rotation planner use it, so it lives apart from both.
 */

/** Where this browser keeps the plans and rotations whose private FFLogs data the user agreed to share. */
const PRIVATE_SHARE_KEY = "fflogs_private_share";
const PRIVATE_SHARE_MAX = 200;

/** The texts of the ask: its title, its text and its OK button. */
export interface PrivateShareTexts {
  title: string;
  text: string;
  ok: string;
}

/** The ask about a plan. */
export const PLAN_SHARE_TEXTS: PrivateShareTexts = {
  title: marker("fightline.privateReport.shareTitle"),
  text: marker("fightline.privateReport.shareText"),
  ok: marker("fightline.privateReport.shareOk"),
};

function agreedPrivateShares(storage: Pick<Storage, "getItem">): string[] {
  try {
    const ids = JSON.parse(storage.getItem(PRIVATE_SHARE_KEY) || "[]");
    return Array.isArray(ids) ? ids.filter((id): id is string => typeof id === "string") : [];
  } catch {
    return [];
  }
}

/**
 * Before the link of a plan or a rotation made from a report that is not public on FFLogs is
 * shared: the user agrees explicitly, once per plan or rotation in this browser (FFLogs API
 * terms, 5c: non-public content is shown to others only with the user's opt-in). Resolves to
 * whether the link may be shared. Without an id it asks every time.
 */
export async function confirmPrivateShare(
  fromPrivateReport: boolean,
  id: string,
  dialogService: Pick<DialogService, "confirm">,
  storage: Pick<Storage, "getItem" | "setItem"> = localStorage,
  texts: PrivateShareTexts = PLAN_SHARE_TEXTS
): Promise<boolean> {
  if (!fromPrivateReport) {
    return true;
  }
  const key = (id || "").toLowerCase();
  const agreed = agreedPrivateShares(storage);
  if (key && agreed.includes(key)) {
    return true;
  }
  const ok = await dialogService.confirm(texts.title, texts.text, texts.ok);
  if (ok && key) {
    storage.setItem(PRIVATE_SHARE_KEY, JSON.stringify([...agreed.filter((it) => it !== key), key].slice(-PRIVATE_SHARE_MAX)));
  }
  return ok;
}
