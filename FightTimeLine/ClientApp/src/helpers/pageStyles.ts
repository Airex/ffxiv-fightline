/** The bundle of src/theme/zorro-pages.less (angular.json): ng-zorro styles only pages and dialogs use. */
export const PAGE_STYLES_HREF = "zorro-pages.css";

let loading: Promise<void> | undefined;

/**
 * Loads the ng-zorro styles of the pages and dialogs, once; resolves when they apply. Call it
 * before showing a page or dialog that loads on demand.
 *
 * The link goes right after the global styles, as if it were part of them: the styles of
 * components, added later in the head, and the dark theme, in the body, still override it.
 * A failed load resolves too: the page then shows with what styles there are.
 */
export function loadPageStyles(doc: Document = document): Promise<void> {
  loading ??= new Promise<void>((resolve) => {
    const link = doc.createElement("link");
    link.rel = "stylesheet";
    link.href = PAGE_STYLES_HREF;
    link.onload = () => resolve();
    link.onerror = () => resolve();

    const globalStyles = doc.head.querySelector('link[rel="stylesheet"][href^="styles"]');
    if (globalStyles) {
      globalStyles.after(link);
    } else {
      doc.head.insertBefore(link, doc.head.querySelector("style"));
    }
  });
  return loading;
}

/** Forgets the link made: for tests. */
export function resetPageStyles(): void {
  loading = undefined;
}
