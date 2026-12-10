import {
  adjacentHelpSection,
  DEFAULT_HELP_SECTION,
  findHelpSection,
  groupHelpSections,
  HELP_LANGUAGES,
  HELP_SECTIONS,
  helpLanguage,
  helpSectionUrl,
  searchHelpSections,
  sectionFromHref,
} from "./help.sections";

// jest runs the specs in node; the project has no node typings, so its globals are declared here
declare const require: (id: string) => any;
declare const __dirname: string;
const fs = require("fs");
const path = require("path");

const DOCS_DIR = path.resolve(__dirname, "../../assets/docs");
const I18N_DIR = path.resolve(__dirname, "../../assets/i18n");
const readSection = (id: string, lang = "en"): string => fs.readFileSync(path.join(DOCS_DIR, lang, id + ".md"), "utf8");
const sectionLinks = (text: string): string[] =>
  Array.from(text.matchAll(/\]\(#([^)]+)\)/g)).map((m) => m[1]).sort();
const readStrings = (lang: string): Record<string, string> =>
  JSON.parse(fs.readFileSync(path.join(I18N_DIR, "lang_" + lang + ".json"), "utf8"));

describe("HELP_SECTIONS", () => {
  it("has unique ids and starts with the default section", () => {
    const ids = HELP_SECTIONS.map((s) => s.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids[0]).toBe(DEFAULT_HELP_SECTION);
  });

  it("has the English text in the translations of the app", () => {
    const en = readStrings("en");
    for (const s of HELP_SECTIONS) {
      expect(en[s.titleKey], s.titleKey).toBe(s.title);
      expect(en[s.group], s.group).toBeTruthy();
    }
  });
});

describe.each(HELP_LANGUAGES as string[])("the help in %s", (lang) => {
  it("has a markdown file for every section, and no file without a section", () => {
    const files = fs.readdirSync(path.join(DOCS_DIR, lang)).map((f: string) => f.replace(/\.md$/, ""));
    expect(files.sort()).toEqual(HELP_SECTIONS.map((s) => s.id).sort());
  });

  it("starts every section with a level-1 heading", () => {
    for (const s of HELP_SECTIONS) {
      expect(readSection(s.id, lang).startsWith("# "), `${lang}/${s.id}.md`).toBe(true);
    }
  });

  it("links only to sections that exist, and to the same ones as the English text", () => {
    for (const s of HELP_SECTIONS) {
      const links = sectionLinks(readSection(s.id, lang));
      for (const target of links) {
        expect(findHelpSection(target), `${lang}/${s.id}.md links to #${target}`).toBeDefined();
      }
      expect(links, `${lang}/${s.id}.md`).toEqual(sectionLinks(readSection(s.id)));
    }
  });

  it("has every text of the dialog translated", () => {
    const en = readStrings("en");
    const strings = readStrings(lang);
    for (const key of Object.keys(en).filter((k) => k.startsWith("help."))) {
      expect(strings[key], `lang_${lang}.json ${key}`).toBeTruthy();
    }
    expect(strings["help.noResults"]).toContain("{{query}}");
  });
});

describe("helpLanguage and helpSectionUrl", () => {
  it("serves a section in the language of the app, or in English", () => {
    expect(helpSectionUrl("faq", "de")).toBe("assets/docs/de/faq.md?v=2");
    expect(helpSectionUrl("faq")).toBe("assets/docs/en/faq.md?v=2");
    expect(helpLanguage("pt")).toBe("en");
    expect(helpLanguage(undefined)).toBe("en");
    expect(helpLanguage("cn")).toBe("cn");
  });

  it("covers every language the app ships translations for", () => {
    const shipped = fs.readdirSync(I18N_DIR)
      .filter((f: string) => /^lang_\w+\.json$/.test(f))
      .map((f: string) => f.slice(5, -5));
    expect([...HELP_LANGUAGES].sort()).toEqual(shipped.sort());
  });
});

describe("adjacentHelpSection", () => {
  it("steps through the sections in reading order", () => {
    expect(adjacentHelpSection(HELP_SECTIONS[0].id, 1)).toBe(HELP_SECTIONS[1]);
    expect(adjacentHelpSection(HELP_SECTIONS[1].id, -1)).toBe(HELP_SECTIONS[0]);
  });

  it("has nothing before the first, after the last, or around an unknown section", () => {
    expect(adjacentHelpSection(HELP_SECTIONS[0].id, -1)).toBeUndefined();
    expect(adjacentHelpSection(HELP_SECTIONS[HELP_SECTIONS.length - 1].id, 1)).toBeUndefined();
    expect(adjacentHelpSection("nope", 1)).toBeUndefined();
  });
});

describe("sectionFromHref", () => {
  it("reads the section of a link to #<id>, also when the browser made it absolute", () => {
    expect(sectionFromHref("#mitigation")).toBe("mitigation");
    expect(sectionFromHref("https://example.test/plan/1#fflogs")).toBe("fflogs");
  });

  it("ignores links to unknown sections and links without a hash", () => {
    expect(sectionFromHref("#nope")).toBeUndefined();
    expect(sectionFromHref("https://www.fflogs.com")).toBeUndefined();
    expect(sectionFromHref("")).toBeUndefined();
    expect(sectionFromHref(null)).toBeUndefined();
  });
});

describe("searchHelpSections", () => {
  const texts = { welcome: "Plan every cooldown", fflogs: "Paste the report link", mitigation: "shield and report" };

  it("returns every section for an empty query", () => {
    expect(searchHelpSections("", texts)).toEqual([...HELP_SECTIONS]);
    expect(searchHelpSections("   ", texts)).toEqual([...HELP_SECTIONS]);
  });

  it("matches titles and texts, ignoring case, keeping reading order", () => {
    expect(searchHelpSections("REPORT", texts).map((s) => s.id)).toEqual(["mitigation", "fflogs"]);
    expect(searchHelpSections("shortcuts", {}).length).toBe(0);
    expect(searchHelpSections("keyboard", {}).map((s) => s.id)).toEqual(["shortcuts"]);
  });

  it("needs every word of the query", () => {
    expect(searchHelpSections("report link", texts).map((s) => s.id)).toEqual(["fflogs"]);
  });

  it("finds topics in the real help texts", () => {
    const real = Object.fromEntries(HELP_SECTIONS.map((s) => [s.id, readSection(s.id)]));
    expect(searchHelpSections("raw damage", real).map((s) => s.id)).toContain("mitigation");
    expect(searchHelpSections("ctrl+z", real).map((s) => s.id)).toContain("shortcuts");
  });
});

describe("groupHelpSections", () => {
  it("groups the sections in reading order without losing any", () => {
    const groups = groupHelpSections(HELP_SECTIONS);
    expect(groups[0].group).toBe(HELP_SECTIONS[0].group);
    expect(groups.flatMap((g) => g.sections)).toEqual([...HELP_SECTIONS]);
  });

  it("leaves out groups with no section", () => {
    expect(groupHelpSections([HELP_SECTIONS[HELP_SECTIONS.length - 1]]).length).toBe(1);
    expect(groupHelpSections([])).toEqual([]);
  });
});
