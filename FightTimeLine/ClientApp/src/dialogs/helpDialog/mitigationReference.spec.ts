import { buildMitigationReference, jobGuideUrl, REFERENCE_LEVEL, Translate } from "./mitigationReference";
import { FFXIVJobRegistryService } from "../../services/jobregistry-ffxiv.service";

// jest runs the specs in node; the project has no node typings, so its globals are declared here
declare const require: (id: string) => any;
declare const __dirname: string;
const fs = require("fs");
const path = require("path");

const strings = (lang: string): Record<string, string> =>
  JSON.parse(fs.readFileSync(path.resolve(__dirname, "../../assets/i18n/lang_" + lang + ".json"), "utf8"));

/** As TranslateService.instant: the string of the key with its {{parameters}} filled in. */
const translator = (lang: string): Translate => {
  const s = strings(lang);
  return (key, params) =>
    (s[key] ?? key).replace(/\{\{\s*(\w+)\s*\}\}/g, (_: string, p: string) => String(params?.[p]));
};

const jobs = () => {
  const registry = new FFXIVJobRegistryService();
  registry.setLevel(REFERENCE_LEVEL);
  return registry.getJobs();
};

describe("the mitigation reference", () => {
  const en = buildMitigationReference(jobs(), "en", translator("en"));
  /** The table row of an ability, without its icon. */
  const rowOf = (name: string) =>
    en
      .split("\n")
      .find((l) => new RegExp(`^\\| (!\\[\\]\\([^)]*\\) )?${name} \\|`).test(l))
      ?.replace(/!\[\]\([^)]*\) /, "");

  it("has a heading, a link to the official job guide and a table for every job", () => {
    for (const job of jobs()) {
      expect(en).toContain(`## ${job.fullName}\n\n[Official job guide](${jobGuideUrl(job, "en")})`);
    }
    expect(jobGuideUrl(jobs().find((j) => j.name === "WHM"), "en")).toBe("https://na.finalfantasyxiv.com/jobguide/whitemage/");
  });

  it("lists every ability of a job at level 100 and none it has lost by then", () => {
    const pld = jobs().find((j) => j.name === "PLD");
    for (const a of Object.values(pld.abilities)) {
      const listed = !!rowOf(a.name.replace(/[()]/g, "\\$&"));
      expect([a.name, listed]).toEqual([a.name, !(a.levelAcquired > 100) && !(a.levelRemoved <= 100)]);
    }
    expect(rowOf("Holy Sheltron")).toBeTruthy();
    expect(rowOf("Sheltron")).toBeUndefined();
  });

  // the values checked against the Patch 7.5 job guides
  it("shows the level, charges and each status of an ability", () => {
    expect(rowOf("Holy Sheltron")).toBe(
      "| Holy Sheltron | 82 | 2 charges, 30 s each | 15% mitigation (self) for 8 s; 15% mitigation (self) for 4 s |"
    );
  });

  it("says who an effect covers: a target, the party, or the user", () => {
    expect(rowOf("Intervention")).toContain("10% mitigation (target) for 8 s");
    expect(rowOf("Divine Veil")).toContain("(party)");
  });

  it("notes a value that depends on other abilities, from its modifier", () => {
    expect(rowOf("Intervention")).toContain("*+10% when cast while the paladin's Rampart or Guardian is active.*");
  });

  it("shows shared recasts, follow-ups and shields from a potency heal", () => {
    expect(rowOf("Bloodwhetting")).toContain("shares its recast with Nascent Flash");
    expect(rowOf("Bloodwhetting")).toContain("shield of a 400 potency heal (self) for 20 s");
    expect(rowOf("Divine Caress")).toMatch(/^\| Divine Caress \| 100 \|/);
    expect(rowOf("Divine Caress")).toContain("only within 30 s after Temperance");
    expect(rowOf("Divine Caress")).toContain("FTL counts one use per Temperance.");
  });

  it("notes an ability whose effect can be ended by hand", () => {
    expect(rowOf("Passage of Arms")).toContain("*Can be ended by hand: set Ends after on a use.*");
    expect(rowOf("Cover")).toContain("*Only when cast on another player. Can be ended by hand: set Ends after on a use.*");
    expect(rowOf("Divine Veil")).not.toContain("ended by hand");
  });

  it("says when a shield is put on again after a hit uses it up (Haima, Panhaima)", () => {
    expect(rowOf("Haima")).toBe(
      "| Haima | 70 | 120 s | shield of 100% of the heal, renewed up to 5 times when a hit uses it up (target) for 15 s |"
    );
    expect(rowOf("Panhaima")).toContain("shield of 100% of the heal, renewed up to 5 times when a hit uses it up (party) for 15 s");
    expect(rowOf("Eukrasian Prognosis II")).not.toContain("renewed");
  });

  it("links an ability's own source and shows its note, where the data gives them", () => {
    const whm = jobs().find((j) => j.name === "WHM");
    const job = {
      ...whm,
      abilities: {
        Temperance: { ...whm.abilities["Temperance"], source: "https://example.org/temperance", note: "help.reference.note.cover" },
      },
    };
    const text = buildMitigationReference([job], "en", translator("en"));

    expect(text).toContain("*Only when cast on another player. [Source](https://example.org/temperance)*");
  });

  it("shows each icon with a URL the markdown link can hold, also in a job folder with a space", () => {
    const icons = en.match(/!\[\]\([^)]*\)/g) ?? [];
    expect(icons.length).toBeGreaterThan(50);
    expect(icons.filter((i) => i.includes(" "))).toEqual([]);
    expect(en).toContain("![](/assets/images/ffhqicons/Dark%20Knight/pve_Living%20Dead.png) Living Dead |");
  });

  it("leaves no parameter or key untranslated", () => {
    expect(en).not.toMatch(/\{\{|undefined|NaN|help\.reference\./);
  });

  it("is in the help's language, with the job guide of that language", () => {
    const de = buildMitigationReference(jobs(), "de", translator("de"));
    const pld = jobs().find((j) => j.name === "PLD");

    expect(de).toContain(`## ${pld.fullNameTranslation.de}`);
    expect(de).toContain("https://de.finalfantasyxiv.com/jobguide/paladin/");
    expect(de).toContain(pld.abilities["Holy Sheltron"]?.translation?.de ?? "Heiliges Schiltron");
    expect(de).not.toMatch(/\{\{|undefined|help\.reference\./);
  });

  it("has every string in every language", () => {
    const keys = Object.keys(strings("en")).filter((k) => k.startsWith("help.reference."));
    expect(keys.length).toBeGreaterThan(20);
    for (const lang of ["de", "fr", "ja", "cn"]) {
      const s = strings(lang);
      expect([lang, keys.filter((k) => !s[k])]).toEqual([lang, []]);
    }
  });
});
