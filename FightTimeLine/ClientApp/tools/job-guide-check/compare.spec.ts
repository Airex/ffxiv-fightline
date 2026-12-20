import { abilityText, compareJob, JobInput, newestMark, updatedList } from "./compare";
import { GuideRow, parseGuide } from "./guide";
import { AbilityFacts } from "./ours";
import { actionRow, DAMNATION, guidePage, RowSpec, traitRow } from "./page.fixture";

const URL = "https://na.finalfantasyxiv.com/jobguide/warrior/";

/** Damnation as our data has it, agreeing with the guide's row in every value. */
const damnation = (over: Partial<AbilityFacts> = {}): AbilityFacts => ({
  name: "Damnation",
  translation: { de: "Verdammnis", fr: "Damnation", ja: "ダムネーション" },
  level: 92,
  recast: 120,
  charges: 1,
  gcd: false,
  statuses: [{ duration: 15, potency: 300, percents: [{ what: "mitigation", value: 40 }] }],
  ...over,
});

const rows = (actions: RowSpec[], traits: RowSpec[] = []): GuideRow[] =>
  parseGuide(
    guidePage([
      { anchor: "anchor__onlyaction", rows: actions.map(actionRow) },
      { anchor: "anchor__onlytrait", rows: traits.map(traitRow) },
    ])
  );

const input = (abilities: AbilityFacts[], actions: RowSpec[] = [DAMNATION], traits: RowSpec[] = []): JobInput => ({
  job: "WAR",
  url: URL,
  abilities,
  rows: rows(actions, traits),
  names: {},
});

/** The findings as [what, ours, guide]. */
const found = (i: JobInput) => compareJob(i).findings.map((f) => [f.what, f.ours, f.guide]);

describe("compareJob", () => {
  it("finds nothing when every value of ours is in the guide's row", () => {
    const result = compareJob(input([damnation()]));

    expect(result.findings).toEqual([]);
    expect(result.missing).toEqual([]);
    expect(result.matched.map((m) => m.ability)).toEqual(["Damnation"]);
  });

  it("matches the name without minding case, spaces or the kind of apostrophe", () => {
    const result = compareJob(
      input([damnation({ name: " damnation " }), damnation({ name: "Arm’s Length", level: 32 })], [
        DAMNATION,
        { ...DAMNATION, id: "tank_action__06", name: "Arm&#39;s Length", level: 32 },
      ])
    );

    expect(result.missing).toEqual([]);
  });

  it("finds a level that differs", () => {
    expect(found(input([damnation({ level: 90 })]))).toEqual([["level", "90", "92"]]);
  });

  it("finds a recast that differs, and takes a charge's recast when it has charges", () => {
    expect(found(input([damnation({ recast: 90 })]))).toEqual([["recast", "90s", "120s"]]);
    expect(found(input([damnation({ recast: 60, charges: 2 })], [{ ...DAMNATION, recast: "60s", content: DAMNATION.content + "<br>Maximum Charges: 2" }]))).toEqual([]);
  });

  it("does not compare the recast of a GCD, whose cooldown in our data is not the game's", () => {
    expect(found(input([damnation({ recast: 7, gcd: true })], [{ ...DAMNATION, recast: "2.5s" }]))).toEqual([]);
  });

  it("takes a recast written in the tooltip, and says when the guide shows none", () => {
    const shown = { ...DAMNATION, recast: "-", content: DAMNATION.content + "<br>Recast timer: 120s" };

    expect(found(input([damnation()], [shown]))).toEqual([]);
    expect(found(input([damnation()], [{ ...DAMNATION, recast: "-" }]))).toEqual([["recast", "120s", "no recast (-)"]]);
    expect(found(input([damnation({ recast: 0 })]))).toEqual([["recast", "none", "120s"]]);
  });

  it("does not take a duration of the same seconds for a recast", () => {
    // Damnation's tooltip has "Duration: 15s"
    expect(found(input([damnation({ recast: 15 })]))).toEqual([["recast", "15s", "120s"]]);
  });

  it("finds charges on one side only", () => {
    const twoCharges = { ...DAMNATION, content: DAMNATION.content + "<br>Maximum Charges: 2" };

    expect(found(input([damnation({ charges: 2 })]))).toEqual([["charges", "2", "1"]]);
    expect(found(input([damnation()], [twoCharges]))).toEqual([["charges", "1", "2"]]);
  });

  it("finds a duration the text does not give, and lists the ones it does", () => {
    const statuses = [{ duration: 10, percents: [] }];

    expect(found(input([damnation({ statuses })]))).toEqual([["duration", "10s", "15s"]]);
  });

  it("takes a duration from a trait that names the ability, and none from a trait past level 100 or naming another", () => {
    const statuses = [{ duration: 20, percents: [] }];
    const enhanced = { id: "trait_action__01", name: "Enhanced Damnation", level: 96, content: "Extends the duration of Damnation.<br>Duration: 20s" };

    expect(found(input([damnation({ statuses })], [DAMNATION], [enhanced]))).toEqual([]);
    expect(found(input([damnation({ statuses })], [DAMNATION], [{ ...enhanced, level: 104 }]))).toEqual([["duration", "20s", "15s"]]);
    expect(found(input([damnation({ statuses })], [DAMNATION], [{ ...enhanced, content: "Damnationless.<br>Duration: 20s" }]))).toEqual([
      ["duration", "20s", "15s"],
    ]);
  });

  it("finds potencies and percents in the text of the ability", () => {
    const agrees = damnation({
      potency: 55,
      statuses: [{ duration: 15, potency: 300, percents: [{ what: "mitigation", value: 40 }] }],
    });
    const differs = damnation({
      potency: 60,
      statuses: [{ duration: 15, potency: 300, percents: [{ what: "mitigation", value: 30 }, { what: "shield", value: 15 }] }],
    });

    expect(found(input([agrees]))).toEqual([]);
    expect(found(input([differs]))).toEqual([
      ["potency", "60", "55, 300"],
      ["mitigation", "30%", "40%"],
      ["shield", "15%", "40%"],
    ]);
  });

  it("reads potencies written with a comma, and a heal's potency after the number", () => {
    const text = abilityText(
      rows([{ ...DAMNATION, content: "Restores HP.<br>Cure Potency: 4,000<br>Galvanize Effect: Absorbs damage equivalent to a heal of 1,200 potency<br>Potency: 100" }])[0],
      []
    );

    expect(text.potencies).toEqual([4000, 1200, 100]);
  });

  it("takes a barrier the size of a heal as a shield of 100% of that heal", () => {
    const shield = (value: number) => damnation({ statuses: [{ duration: 15, percents: [{ what: "shield from a heal", value }] }] });
    const healOf = { ...DAMNATION, content: "Creates a barrier that absorbs damage equivalent to a heal of 1,000 potency.<br>Duration: 15s" };
    const restored = { ...DAMNATION, content: "Cure Potency: 250<br>Erects a magicked barrier which nullifies damage equaling the amount of HP restored<br>Duration: 15s" };
    const share = { ...DAMNATION, content: "Cure Potency: 200<br>Erects a magicked barrier which nullifies damage equaling 180% of the amount of HP restored<br>Duration: 15s" };

    expect(found(input([shield(100)], [healOf]))).toEqual([]);
    expect(found(input([shield(100)], [restored]))).toEqual([]);
    expect(found(input([shield(180)], [share]))).toEqual([]);
    // "180% of the amount of HP restored" is not the whole heal
    expect(found(input([shield(100)], [share]))).toEqual([["shield from a heal", "100%", "180%"]]);
    // only a shield from a heal is read so
    expect(found(input([damnation({ statuses: [{ duration: 15, percents: [{ what: "shield", value: 100 }] }] })], [healOf]))).toEqual([
      ["shield", "100%", "none"],
    ]);
  });

  it("reads \"suffer 85% of all damage\" as 15% mitigation", () => {
    const area = { ...DAMNATION, content: "Creates a designated area in which party members will only suffer 85% of all damage inflicted.<br>Duration: 15s" };
    const mitigation = (value: number) => damnation({ statuses: [{ duration: 15, percents: [{ what: "mitigation", value }] }] });

    expect(found(input([mitigation(15)], [area]))).toEqual([]);
    expect(found(input([mitigation(10)], [area]))).toEqual([["mitigation", "10%", "85%"]]);
  });

  it("does not compare the 100% mitigation of an invulnerability, which the guide gives no number for", () => {
    const statuses = [{ duration: 15, percents: [{ what: "mitigation", value: 100 }] }];

    expect(found(input([damnation({ invuln: true, statuses })]))).toEqual([]);
    expect(found(input([damnation({ statuses })]))).toEqual([["mitigation", "100%", "40%"]]);
    // its other values still are
    expect(found(input([damnation({ invuln: true, statuses: [{ duration: 15, percents: [{ what: "mitigation", value: 30 }] }] })]))).toEqual([
      ["mitigation", "30%", "40%"],
    ]);
  });

  it("compares the names of each language read with the row of the same id", () => {
    const other = (name: string): GuideRow[] => rows([{ ...DAMNATION, name }]);
    const result = compareJob({
      ...input([damnation({ translation: { de: "Verdammnis", fr: "Damnation  ", ja: "ダムネション" } })]),
      names: { de: other("Verdammnis"), fr: other("Damnation"), ja: other("ダムネーション") },
    });

    expect(result.findings.map((f) => [f.what, f.ours, f.guide])).toEqual([["name (ja)", "ダムネション", "ダムネーション"]]);
  });

  it("finds a name we lack, and a row the other language does not have", () => {
    const result = compareJob({
      ...input([damnation({ translation: { de: "Verdammnis" } })]),
      names: { de: rows([{ ...DAMNATION, id: "pve_action__30" }]), fr: rows([DAMNATION]) },
    });

    expect(result.findings.map((f) => [f.what, f.ours, f.guide])).toEqual([
      ["name (de)", "Verdammnis", "no row pve_action__31"],
      ["name (fr)", "(none)", "Damnation"],
    ]);
  });

  it("notes the better source of an ability on its findings", () => {
    const [finding] = compareJob(input([damnation({ level: 90, source: "https://example.org/damnation" })])).findings;

    expect(finding.note).toBe("our value from https://example.org/damnation");
  });

  it("lists an ability with no row of actions as not in the guide, and does not match it to a trait or PvP row", () => {
    const result = compareJob(
      input([damnation({ name: "Medicine", level: 1 }), damnation({ name: "Tank Mastery", level: 1 })], [DAMNATION], [
        { id: "trait_action__01", name: "Tank Mastery", level: 1, content: "x" },
      ])
    );

    expect(result.missing).toEqual([
      { job: "WAR", ability: "Medicine", level: 1 },
      { job: "WAR", ability: "Tank Mastery", level: 1 },
    ]);
  });

  it("uses an alias for an ability the guide names otherwise, and says so", () => {
    const result = compareJob(input([damnation({ name: "Old Damnation" })]), { "Old Damnation": "Damnation" });

    expect(result.missing).toEqual([]);
    expect(result.aliases).toEqual([{ ours: "Old Damnation", guide: "Damnation" }]);
  });

  it("says the markup changed when a matched row has no level or tooltip", () => {
    expect(() => compareJob(input([damnation()], [{ ...DAMNATION, level: undefined }]))).toThrow(
      `the guide's markup changed: ${URL} (row pve_action__31 (Damnation) has no level)`
    );
    expect(() => compareJob(input([damnation()], [{ ...DAMNATION, content: undefined }]))).toThrow("has no tooltip");
  });
});

describe("the abilities marked as updated", () => {
  const DEC_16 = 1797408000;
  const DEC_02 = DEC_16 - 14 * 86400;
  const marked = (): JobInput =>
    input(
      // Holmgang's level differs
      [damnation(), damnation({ name: "Holmgang", level: 40 }), damnation({ name: "Equilibrium", level: 58, statuses: [] })],
      [
        { ...DAMNATION, updated: DEC_16 },
        { ...DAMNATION, id: "pve_action__10", name: "Holmgang", level: 42, added: DEC_02 },
        { ...DAMNATION, id: "pve_action__12", name: "Equilibrium", level: 58 },
        { ...DAMNATION, id: "pve_action__99", name: "Not Ours", level: 100, updated: DEC_16 + 86400 },
      ]
    );

  it("are those with the newest mark of all rows read, whether they differ or not", () => {
    const i = marked();
    const result = compareJob(i);
    const newest = newestMark([i.rows, rows([{ ...DAMNATION, updated: DEC_16 }])]);

    expect(newest).toBe(DEC_16 + 86400);
    expect(updatedList([result], DEC_16)).toEqual([{ job: "WAR", ability: "Damnation", date: DEC_16, differs: false }]);
  });

  it("leave out the marks of PvP rows when finding the newest", () => {
    const page = parseGuide(
      guidePage([
        { anchor: "anchor__onlyaction", rows: [actionRow({ ...DAMNATION, updated: DEC_16 })] },
        { anchor: "anchor__pvp_onlyaction", rows: [actionRow({ ...DAMNATION, id: "pvp_action__04", updated: DEC_16 + 33 * 86400 })] },
      ])
    );

    expect(newestMark([page])).toBe(DEC_16);
  });

  it("are those marked since a day when one is given", () => {
    const result = compareJob(marked());

    expect(updatedList([result], DEC_16, DEC_02).map((u) => [u.ability, u.date, u.differs])).toEqual([
      ["Damnation", DEC_16, false],
      ["Holmgang", DEC_02, true],
    ]);
  });
});
