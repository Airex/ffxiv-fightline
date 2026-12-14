import type { MitigationsResult } from "../../core/Defensives/types";
import { exportFileName } from "../fightline/menu/menu.model";
import { pageBackground, renderPng as renderElement } from "../../helpers/pngImage";

// what the table view and the opener image of the rotation planner share
export { canCopyImage, copyImage, download, pageBackground } from "../../helpers/pngImage";

/** What the picture of the table is made with. */
export type TableImageOptions = {
  /** written above the table; none when empty */
  title: string;
  /** rows of attacks that nobody mitigates or shields are left out */
  hideUnmitigated: boolean;
};

/** Whether an attack is mitigated or shielded for anyone it hits. */
export function isMitigated(result: MitigationsResult | undefined): boolean {
  return !!result && result.mitigations.some((m) => m.mitigation > 0 || m.shield > 0);
}

/**
 * The rows the picture shows: those on the screen, without the attacks nobody mitigates
 * when that is asked. A row that is not an attack is kept.
 */
export function rowsForImage<R extends { attack?: { id: string } }>(
  rows: R[],
  hideUnmitigated: boolean,
  mitigationOf: (attackId: string) => MitigationsResult | undefined
): R[] {
  if (!hideUnmitigated) {
    return rows;
  }
  return rows.filter((r) => !r.attack || isMitigated(mitigationOf(r.attack.id)));
}

/** The name of the picture's file: its title, or `plan` without one. */
export function imageFileName(title: string | null | undefined): string {
  return exportFileName(title, ".png");
}

// what a table has for editing it: not part of what the picture shows
const LEFT_OUT = [
  "tv-row-menu",
  "tv-cell-add",
  "tv-job-remove",
  "tv-legend-hint",
  "ant-table-filter-trigger",
];

/** Whether an element of the table is drawn in the picture. Text and other nodes are. */
export function keptInImage(node: Node): boolean {
  const classes = (node as Element).classList;
  return !classes || !LEFT_OUT.some((c) => classes.contains(c));
}

/** A PNG of the table: on the page's colour, without what the table has for editing it. */
export function renderPng(element: HTMLElement): Promise<Blob> {
  return renderElement(element, { background: pageBackground(element), filter: keptInImage });
}
