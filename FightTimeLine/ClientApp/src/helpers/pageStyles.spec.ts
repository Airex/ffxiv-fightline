import { PAGE_STYLES_HREF, loadPageStyles, resetPageStyles } from "./pageStyles";

describe("loadPageStyles", () => {
  let doc: Document;

  const pageLinks = () => [...doc.head.querySelectorAll(`link[href="${PAGE_STYLES_HREF}"]`)] as HTMLLinkElement[];

  beforeEach(() => {
    resetPageStyles();
    doc = document.implementation.createHTMLDocument("test");
  });

  it("puts the link right after the global styles, before the styles of components", () => {
    doc.head.innerHTML =
      '<style id="critical"></style><link rel="stylesheet" href="styles-ABC.css"><style id="component"></style>';

    loadPageStyles(doc);

    const order = [...doc.head.children].map((e) => e.id || e.getAttribute("href"));
    expect(order).toEqual(["critical", "styles-ABC.css", PAGE_STYLES_HREF, "component"]);
  });

  it("goes before the first style when there is no global styles link", () => {
    doc.head.innerHTML = '<meta charset="utf-8"><style id="component"></style>';

    loadPageStyles(doc);

    expect([...doc.head.children].map((e) => e.tagName)).toEqual(["META", "LINK", "STYLE"]);
  });

  it("adds the link once and resolves when it has loaded", async () => {
    let resolved = false;
    const first = loadPageStyles(doc).then(() => (resolved = true));
    const second = loadPageStyles(doc);

    expect(pageLinks().length).toBe(1);
    await Promise.resolve();
    expect(resolved).toBe(false);

    pageLinks()[0].onload(new Event("load"));
    await first;
    await second;
    expect(resolved).toBe(true);
  });

  it("resolves when the styles fail to load: the page shows anyway", async () => {
    const loaded = loadPageStyles(doc);

    pageLinks()[0].onerror(new Event("error"));

    await expect(loaded).resolves.toBeUndefined();
  });
});
