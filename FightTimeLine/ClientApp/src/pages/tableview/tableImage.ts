import type { MitigationsResult } from "../../core/Defensives/types";
import { exportFileName } from "../fightline/menu/menu.model";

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

/** The colour behind the page, so a picture is not transparent where the page is not. */
export function pageBackground(element: Element): string {
  for (let e: Element | null = element; e; e = e.parentElement) {
    const color = getComputedStyle(e).backgroundColor;
    if (color && color !== "transparent" && !/^rgba\(.*,\s*0\)$/.test(color)) {
      return color;
    }
  }
  return "#ffffff";
}

/**
 * A PNG of an element. The library that draws it is loaded the first time a picture is
 * made: nobody else downloads it.
 */
export async function renderPng(element: HTMLElement): Promise<Blob> {
  const { toBlob } = await import("html-to-image");
  const blob = await toBlob(element, {
    backgroundColor: pageBackground(element),
    pixelRatio: Math.min(2, window.devicePixelRatio || 1) || 1,
    filter: keptInImage,
  });
  if (!blob) {
    throw new Error("The picture of the table could not be made.");
  }
  return blob;
}

/** Downloads a file. */
export function download(blob: Blob, fileName: string): void {
  const link = document.createElement("a");
  const url = URL.createObjectURL(blob);
  link.style.display = "none";
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

/** Whether pictures can be put on the clipboard here (not on every browser, and only over HTTPS). */
export function canCopyImage(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof (window as any).ClipboardItem === "function" &&
    !!navigator.clipboard?.write
  );
}

/**
 * Puts a picture on the clipboard. It is given while it is being made: Safari keeps the
 * click that asked for it only when the clipboard is written to straight away.
 */
export function copyImage(png: Promise<Blob>): Promise<void> {
  const ClipboardItemCtor = (window as any).ClipboardItem;
  return navigator.clipboard.write([new ClipboardItemCtor({ "image/png": png })]);
}
