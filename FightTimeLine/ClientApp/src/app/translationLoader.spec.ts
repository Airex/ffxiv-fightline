import { firstValueFrom } from "rxjs";
import { BundledTranslateLoader, loadTranslation, TRANSLATIONS } from "./translationLoader";

describe("the translations", () => {
  it("are there for every language of the site", async () => {
    expect(Object.keys(TRANSLATIONS)).toEqual(["en", "de", "fr", "ja", "cn"]);
    for (const lang of Object.keys(TRANSLATIONS)) {
      const texts = await loadTranslation(lang);
      expect(typeof texts["fightline.toolbar.menu.new"]).toBe("string");
    }
  });

  it("have the same keys in every language", async () => {
    const keys = async (lang: string) => Object.keys(await loadTranslation(lang)).sort();
    const en = await keys("en");
    for (const lang of ["de", "fr", "ja", "cn"]) {
      expect(await keys(lang)).toEqual(en);
    }
  });

  // as a missing file did: the fallback language is used
  it("fail for a language the site does not have", async () => {
    await expect(loadTranslation("xx")).rejects.toThrow("xx");
    await expect(loadTranslation("toString")).rejects.toThrow();
  });

  it("are given to ngx-translate by the loader", async () => {
    const texts = await firstValueFrom(new BundledTranslateLoader().getTranslation("de"));

    expect(texts["fightline.toolbar.menu.new"]).toBe("Neu");
  });
});
