import { createController, createHolders } from "../tests/testFunctions";
import { DamageType } from "./Models";
import { bossGroup } from "./Plan/PlanContext";
import { canonical, countChanges, diffPlans, VERSION_MARK_PREFIX, VersionChange, versionMarkItems } from "./PlanVersionDiff";
import { IAbilityUsageData, IBossAbilityUsageData, IDowntimeSerializeData, IFightSerializeData, IJobSerializeData } from "./SerializeController";
import { Utils } from "./Utils";

// Two plans as Save writes them, matched by the ids of their parts.

const job = (id: string, name: string, more: Partial<IJobSerializeData> = {}): IJobSerializeData =>
  ({ id, name, order: 0, pet: undefined, stats: {}, filter: undefined, compact: false, collapsed: false, ...more } as IJobSerializeData);

const use = (id: string, jobId: string, name: string, start: string, settings: unknown = null): IAbilityUsageData => ({
  id,
  job: jobId,
  name,
  start,
  settings: JSON.stringify(settings),
});

const attack = (id: string, name: string, offset: string, more: object = {}): IBossAbilityUsageData =>
  ({ id, ability: { name, offset, type: DamageType.Magical, ...more } } as IBossAbilityUsageData);

function plan(parts: {
  jobs?: IJobSerializeData[];
  abilities?: IAbilityUsageData[];
  attacks?: IBossAbilityUsageData[];
  downTimes?: IDowntimeSerializeData[];
  more?: Partial<IFightSerializeData>;
}): IFightSerializeData {
  return {
    jobs: parts.jobs || [],
    abilities: parts.abilities || [],
    stances: [],
    abilityMaps: [],
    initialTarget: bossGroup,
    boss: { id: "", name: "", ref: 0, data: JSON.stringify({ attacks: parts.attacks || [], downTimes: parts.downTimes || [] }) },
    ...(parts.more || {}),
  } as IFightSerializeData;
}

const at = (offset: string) => Utils.getDateFromOffset(offset).valueOf();
const short = (c: VersionChange) => `${c.subject} ${c.kind} ${c.id}`;

describe("diffPlans", () => {
  it("finds nothing between a plan and itself", () => {
    const p = plan({
      jobs: [job("war", "WAR", { actorName: "Bob" })],
      abilities: [use("u1", "war", "Rampart", "00:10")],
      attacks: [attack("b1", "Raidwide", "00:30")],
    });

    expect(diffPlans(p, JSON.parse(JSON.stringify(p))).changes).toEqual([]);
  });

  it("matches uses by id: moved, added, removed, and a changed note", () => {
    const a = plan({
      jobs: [job("war", "WAR")],
      abilities: [
        use("u1", "war", "Rampart", "00:10"),
        use("u2", "war", "Vengeance", "00:20"),
        use("u3", "war", "Reprisal", "00:30", [{ name: "note", value: "first" }]),
      ],
    });
    const b = plan({
      jobs: [job("war", "WAR")],
      abilities: [
        use("u1", "war", "Rampart", "00:40"),
        use("u3", "war", "Reprisal", "00:30", [{ name: "note", value: "second" }]),
        use("u4", "war", "Holmgang", "01:00"),
      ],
    });

    const { changes, counts } = diffPlans(a, b);

    const moved = changes.find((c) => c.id === "u1");
    expect(moved).toMatchObject({ subject: "use", kind: "moved", jobId: "war", name: "Rampart", atA: at("00:10"), atB: at("00:40"), valueA: "00:10", valueB: "00:40" });
    expect(changes.find((c) => c.id === "u2")).toMatchObject({ kind: "removed", atA: at("00:20") });
    expect(changes.find((c) => c.id === "u4")).toMatchObject({ kind: "added", atB: at("01:00") });
    expect(changes.find((c) => c.id === "u3")).toMatchObject({ kind: "changed", fields: ["settings"], valueA: "first", valueB: "second" });
    expect(counts).toEqual({ usesMoved: 1, usesAdded: 1, usesRemoved: 1, attacks: 0, other: 1 });
  });

  it("finds a use that is ended by hand in one of them only", () => {
    const withSettings = (settings: unknown) => plan({ jobs: [job("pld", "PLD")], abilities: [use("u1", "pld", "Passage of Arms", "00:10", settings)] });
    const note = { name: "note", value: "" };

    const { changes } = diffPlans(withSettings([note]), withSettings([note, { name: "endsAfter", value: 5 }]));

    expect(changes).toHaveLength(1);
    expect(changes[0]).toMatchObject({ subject: "use", kind: "changed", id: "u1", fields: ["settings"] });
  });

  it("does not count settings written once or twice as JSON as a change", () => {
    const settings = [{ name: "note", value: "x" }];
    const a = plan({ jobs: [job("war", "WAR")], abilities: [{ ...use("u1", "war", "Rampart", "00:10"), settings: JSON.stringify(JSON.stringify(settings)) }] });
    const b = plan({ jobs: [job("war", "WAR")], abilities: [use("u1", "war", "Rampart", "00:10", settings)] });

    expect(diffPlans(a, b).changes).toEqual([]);
  });

  it("finds a use whose id now has another ability as one removed and one added", () => {
    const a = plan({ jobs: [job("war", "WAR")], abilities: [use("u1", "war", "Rampart", "00:10")] });
    const b = plan({ jobs: [job("war", "WAR")], abilities: [use("u1", "war", "Vengeance", "00:10")] });

    expect(diffPlans(a, b).changes.map(short)).toEqual(["use removed u1", "use added u1"]);
  });

  it("finds the party's changes: a job added, removed, and its player, stats and pet", () => {
    const a = plan({ jobs: [job("war", "WAR", { actorName: "Bob", stats: { hp: 1 } }), job("sch", "SCH", { pet: "Eos" }), job("whm", "WHM")] });
    const b = plan({ jobs: [job("war", "WAR", { actorName: "Cid", stats: { hp: 2 } }), job("sch", "SCH", { pet: "Selene" }), job("drg", "DRG")] });

    const { changes } = diffPlans(a, b);

    expect(changes.find((c) => c.id === "war")).toMatchObject({ kind: "changed", fields: ["player", "stats"], valueA: "Bob", valueB: "Cid" });
    expect(changes.find((c) => c.id === "sch")).toMatchObject({ kind: "changed", fields: ["pet"], valueA: "Eos", valueB: "Selene" });
    expect(changes.find((c) => c.id === "whm")).toMatchObject({ subject: "job", kind: "removed", name: "WHM" });
    expect(changes.find((c) => c.id === "drg")).toMatchObject({ subject: "job", kind: "added", name: "DRG" });
  });

  it("names the player of a use's job, from the side that still has the job", () => {
    const a = plan({ jobs: [job("war", "WAR", { actorName: "Bob" })], abilities: [use("u1", "war", "Rampart", "00:10")] });
    const b = plan({});

    expect(diffPlans(a, b).changes.find((c) => c.id === "u1")).toMatchObject({ jobName: "WAR", actorName: "Bob" });
  });

  it("finds the boss attacks moved, added, removed and changed, with what changed", () => {
    const a = plan({
      attacks: [attack("b1", "Raidwide", "00:30"), attack("b2", "Buster", "01:00", { rawDamage: 1000 }), attack("b3", "Gone", "02:00")],
    });
    const b = plan({
      attacks: [attack("b1", "Raidwide", "00:35"), attack("b2", "Big buster", "01:00", { rawDamage: 2000, tags: ["Tankbuster"] }), attack("b4", "New", "03:00")],
    });

    const { changes, counts } = diffPlans(a, b);

    expect(changes.map(short)).toEqual(["attack moved b1", "attack changed b2", "attack removed b3", "attack added b4"]);
    expect(changes.find((c) => c.id === "b2")).toMatchObject({
      fields: ["name", "damage", "tags"],
      valueA: "Buster · 1000",
      valueB: "Big buster · 2000",
    });
    expect(counts.attacks).toBe(4);
  });

  it("finds an attack that was moved and changed as two changes", () => {
    const a = plan({ attacks: [attack("b1", "Raidwide", "00:30")] });
    const b = plan({ attacks: [attack("b1", "Big raidwide", "00:40")] });

    expect(diffPlans(a, b).changes.map(short)).toEqual(["attack moved b1", "attack changed b1"]);
  });

  it("finds the phases, the sequences and the plan's settings", () => {
    const a = plan({
      jobs: [job("war", "WAR", { actorName: "Bob" })],
      downTimes: [
        { id: "d1", start: "01:00", end: "01:30", color: "#111111", comment: "Adds" },
        { id: "d2", start: "02:00", end: "02:30", color: "", comment: "" },
      ],
      more: {
        sequences: [{ id: "q1", name: "Opener", attacks: [] }, { id: "q2", name: "Gone", attacks: [] }],
        initialTarget: "war",
        level: 100,
        shieldsCarryOver: true,
        autoPlan: { settings: {} as any, excludedPlayers: [] },
      },
    });
    a.boss = { ...a.boss, id: "boss-1", name: "One", ref: 1 };
    const b = plan({
      jobs: [job("war", "WAR", { actorName: "Bob" })],
      downTimes: [{ id: "d1", start: "01:10", end: "01:30", color: "#222222", comment: "Adds" }],
      more: {
        sequences: [{ id: "q1", name: "Opener 2", attacks: [] }, { id: "q3", name: "New", attacks: [] }],
        initialTarget: bossGroup,
        level: 90,
        fromPrivateReport: true,
      },
    });
    b.boss = { ...b.boss, id: "boss-2", name: "Two", ref: 2 };

    const { changes } = diffPlans(a, b);

    expect(changes.map(short)).toEqual([
      "setting changed boss",
      "setting changed initialTarget",
      "setting changed level",
      "setting changed shieldsCarryOver",
      "setting changed fromPrivateReport",
      "setting changed autoPlan",
      "sequence removed q2",
      "sequence changed q1",
      "sequence added q3",
      "phase changed d1",
      "phase removed d2",
    ]);
    expect(changes.find((c) => c.id === "boss")).toMatchObject({ valueA: "One", valueB: "Two" });
    expect(changes.find((c) => c.id === "initialTarget")).toMatchObject({ valueA: "Bob", valueB: undefined });
    expect(changes.find((c) => c.id === "level")).toMatchObject({ valueA: "100", valueB: "90" });
    expect(changes.find((c) => c.id === "shieldsCarryOver")).toMatchObject({ valueA: "on", valueB: "off" });
    expect(changes.find((c) => c.id === "d1")).toMatchObject({ fields: ["time", "color"], atA: at("01:00"), atB: at("01:10") });
  });

  it("puts what has no time first, then the rest by time", () => {
    const a = plan({
      jobs: [job("war", "WAR")],
      abilities: [use("u1", "war", "Rampart", "01:00")],
      attacks: [attack("b1", "Raidwide", "00:30")],
    });
    const b = plan({
      jobs: [job("war", "WAR"), job("sch", "SCH")],
      abilities: [use("u1", "war", "Rampart", "00:10")],
      attacks: [attack("b1", "Raidwide", "00:20")],
    });

    expect(diffPlans(a, b).changes.map(short)).toEqual(["job added sch", "use moved u1", "attack moved b1"]);
  });

  it("reads a broken plan as far as it can", () => {
    const broken = { jobs: "no", abilities: [null, 1, { name: "x" }], boss: { data: "{not json" }, sequences: {} } as unknown as IFightSerializeData;
    const p = plan({ jobs: [job("war", "WAR")], abilities: [use("u1", "war", "Rampart", "00:10")] });

    expect(() => diffPlans(broken, p)).not.toThrow();
    expect(diffPlans(broken, p).changes.map(short)).toEqual(["job added war", "use added u1"]);
    expect(() => diffPlans(undefined, undefined)).not.toThrow();
  });

  it("counts the rest as other changes", () => {
    expect(countChanges([{ subject: "stance", kind: "moved", id: "s", name: "x" }, { subject: "setting", kind: "changed", id: "level", name: "level" }]))
      .toEqual({ usesMoved: 0, usesAdded: 0, usesRemoved: 0, attacks: 0, other: 2 });
  });
});

describe("canonical", () => {
  it("gives the same text for the same content whatever the order of the keys", () => {
    expect(canonical({ b: 1, a: [{ d: 2, c: undefined }] })).toBe(canonical({ a: [{ d: 2 }], b: 1 }));
    expect(canonical({ a: 1 })).not.toBe(canonical({ a: 2 }));
  });
});

describe("versionMarkItems", () => {
  afterEach(() => localStorage.clear());

  function current() {
    localStorage.setItem("lang", "en");
    const holders = createHolders();
    const controller = createController(holders);
    controller.party.addJob("war", "WAR", "Bob");
    return holders;
  }

  const t = (key: string, params?: Record<string, unknown>) => `${key}${params ? " " + JSON.stringify(params) : ""}`;

  it("marks a moved use at its time in the version, an added one at its time now, a removed one at the version's", () => {
    const holders = current();
    const a = plan({
      jobs: [job("war", "WAR")],
      abilities: [use("u1", "war", "Rampart", "00:10"), use("u2", "war", "Vengeance", "00:20")],
    });
    const b = plan({
      jobs: [job("war", "WAR")],
      abilities: [use("u1", "war", "Rampart", "00:40"), use("u3", "war", "Reprisal", "01:00")],
    });

    const { uses, attacks } = versionMarkItems(holders, diffPlans(a, b), "Before pull", t);

    const rampart = holders.abilities.getByParentAndAbility("war", "Rampart");
    const vengeance = holders.abilities.getByParentAndAbility("war", "Vengeance");
    const reprisal = holders.abilities.getByParentAndAbility("war", "Reprisal");
    expect(uses.map((it) => [it.id, it.group, (it.start as Date).valueOf(), it.className])).toEqual([
      [VERSION_MARK_PREFIX + "use_moved_u1", rampart.id, at("00:10"), "versionMark moved"],
      [VERSION_MARK_PREFIX + "use_removed_u2", vengeance.id, at("00:20"), "versionMark removed"],
      [VERSION_MARK_PREFIX + "use_added_u3", reprisal.id, at("01:00"), "versionMark added"],
    ]);
    expect(uses.every((it) => it.type === "background")).toBe(true);
    expect(uses[0].content).toContain('versions.mark.moved {"name":"Before pull","time":"00:10"}'.replace(/"/g, "&quot;"));
    expect(attacks).toEqual([]);
  });

  it("marks the boss attacks on the boss row, and nothing for a use of a job the plan no longer has", () => {
    const holders = current();
    const a = plan({
      jobs: [job("war", "WAR"), job("sch", "SCH")],
      abilities: [use("u9", "sch", "Sacred Soil", "00:10")],
      attacks: [attack("b1", "Raidwide", "00:30"), attack("b2", "Buster", "01:00")],
    });
    const b = plan({ jobs: [job("war", "WAR")], attacks: [attack("b1", "Raidwide", "00:35"), attack("b2", "Big buster", "01:00")] });

    const { uses, attacks } = versionMarkItems(holders, diffPlans(a, b), "v1", t);

    expect(uses).toEqual([]);
    expect(attacks.map((it) => [it.group, (it.start as Date).valueOf(), it.className])).toEqual([
      [bossGroup, at("00:30"), "versionMark moved"],
      [bossGroup, at("01:00"), "versionMark changed"],
    ]);
  });

  it("writes the version's name into the tooltip as text, not as markup", () => {
    const holders = current();
    const a = plan({ jobs: [job("war", "WAR")], abilities: [use("u1", "war", "Rampart", "00:10")] });
    const b = plan({ jobs: [job("war", "WAR")] });

    const { uses } = versionMarkItems(holders, diffPlans(a, b), '<img src=x onerror="alert(1)">', t);

    expect(uses[0].content).not.toContain("<img");
  });
});
