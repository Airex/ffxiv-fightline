// jest runs the specs in node; the project has no node typings, so its globals are declared here
declare const require: (id: string) => any;
declare const __dirname: string;
const fs = require("fs");
const path = require("path");

const I18N_DIR = path.resolve(__dirname, "../assets/i18n");
const read = (lang: string): Record<string, string> =>
  JSON.parse(fs.readFileSync(path.join(I18N_DIR, "lang_" + lang + ".json"), "utf8"));
const placeholders = (value: string): string[] => (value.match(/{{\s*\w+\s*}}/g) || []).map((p) => p.replace(/\s/g, "")).sort();

const en = read("en");
const others: string[] = fs.readdirSync(I18N_DIR)
  .filter((f: string) => /^lang_\w+\.json$/.test(f))
  .map((f: string) => f.slice(5, -5))
  .filter((lang: string) => lang !== "en");

describe.each(others)("lang_%s.json", (lang) => {
  const strings = read(lang);

  it("has the same keys as the English strings", () => {
    expect(Object.keys(strings).sort()).toEqual(Object.keys(en).sort());
  });

  // ngx-translate shows an empty value as it is: the label is blank, and the Filter and
  // View menus leave such an option out
  it("has no empty value where the English one has text", () => {
    const empty = Object.keys(en).filter((k) => en[k] && strings[k] !== undefined && !strings[k].trim());
    expect(empty).toEqual([]);
  });

  it("keeps the placeholders of the English strings", () => {
    for (const key of Object.keys(en)) {
      if (strings[key] !== undefined) {
        expect(placeholders(strings[key]), `${lang} ${key}`).toEqual(placeholders(en[key]));
      }
    }
  });
});
