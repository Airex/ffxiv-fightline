/*
 * Pictures of a part of a page, as PNG files: the table view's image and the rotation planner's
 * opener image. The library that draws them is loaded the first time a picture is made.
 */

/** How a picture is drawn. */
export interface PngOptions {
  /** The colour behind what is drawn, so the picture is not transparent. */
  background: string;
  /** Whether a node is drawn; every node is without it. */
  filter?: (node: Node) => boolean;
  /** Pixels of the picture for one pixel of the page; at most 2, as the screen has it, without it. */
  pixelRatio?: number;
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
export async function renderPng(element: HTMLElement, options: PngOptions): Promise<Blob> {
  const { toBlob } = await import("html-to-image");
  const blob = await toBlob(element, {
    backgroundColor: options.background,
    pixelRatio: options.pixelRatio ?? (Math.min(2, window.devicePixelRatio || 1) || 1),
    ...(options.filter ? { filter: options.filter } : {}),
  });
  if (!blob) {
    throw new Error("The picture could not be made.");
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
