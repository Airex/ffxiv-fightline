import { addPhase, aoe, boss, endsAfter, hits, job, jobs, play, target } from "../../tests/testFunctions";
import { LocalStorageService } from "../../services/LocalStorageService";
import { ChoiceOptionsSetting, IExportItemCommon, IExportResultSet, ITableOptions, TableOptionSettingType } from "../ExportModels";
import { DamageType, IBossAbility } from "../Models";
import { PresenterManager } from "../PresentationManager";
import { CheatSheetOptions, CheatSheetRow, CheatSheetTemplate } from "./CheatSheetTemplate";

describe("CheatSheetTemplate", () => {
  afterEach(() => localStorage.clear());

  const context = (p: ReturnType<typeof play>, options: ITableOptions = {}, fightName?: string) => ({
    holders: p.holders,
    options,
    presenter: new PresenterManager(new LocalStorageService()),
    jobRegistry: null,
    fightName,
  });
  const build = (p: ReturnType<typeof play>, options: ITableOptions = {}): IExportResultSet =>
    new CheatSheetTemplate().buildTable(context(p, options));
  const texts = (set: IExportResultSet, column: string) =>
    set.rows.map((r) =>
      r.cells[set.columns.findIndex((c) => c.name === column)].items.map((i) => (i as IExportItemCommon).text)
    );
  const abilities = (set: IExportResultSet) =>
    set.rows.map((r) => (r.filterData as CheatSheetRow).use.ability.ability.name);
  /** The For cell of the row of the ability. */
  const forOf = (set: IExportResultSet, ability: string) =>
    texts(set, "for")[abilities(set).indexOf(ability)];

  it("lists the chosen player's uses only, in time order, whatever the ability", () => {
    const p = play(
      job("WHM"),
      job("WAR"),
      jobs.WAR("1:00", "Rampart"),
      jobs.WAR("0:30", "Provoke"),
      jobs.WAR("2:00", "Reprisal"),
      jobs.WAR("0:10", "Medicine"),
      jobs.WAR("1:30", "Infuriate"),
      jobs.WHM("0:20", "Tetragrammaton")
    );

    const set = build(p);
    expect(set.columns.map((c) => c.name)).toEqual(["time", "ability", "for"]);
    expect(abilities(set)).toEqual(["Medicine", "Provoke", "Rampart", "Infuriate", "Reprisal"]);
    expect(texts(set, "time")).toEqual([["00:10"], ["00:30"], ["01:00"], ["01:30"], ["02:00"]]);
    // a click on the ability selects the use
    const ability = set.rows[2].cells[1].items[0] as IExportItemCommon;
    expect(ability.refId).toBe((set.rows[2].filterData as CheatSheetRow).use.id);
    expect(ability.text).toBe("Rampart");

    expect(abilities(build(p, { [CheatSheetOptions.Player]: "WHM" }))).toEqual(["Tetragrammaton"]);
  });

  it("lists for a party defensive every attack while it is on", () => {
    const p = play(
      job("WAR"),
      job("WHM"),
      boss("1:55", "Before", aoe),
      boss("2:03", "Raidwide", aoe),
      boss("2:06", "On the healer", hits("targeted", "WHM")),
      boss("2:40", "Later", aoe),
      jobs.WAR("2:00", "Reprisal")
    );

    expect(forOf(build(p), "Reprisal")).toEqual(["Raidwide 02:03", "On the healer 02:06"]);
  });

  it("lists for a defensive of its user only the attacks that hit the user", () => {
    const p = play(
      job("WAR"),
      job("WHM"),
      boss("1:03", "Raidwide", aoe),
      boss("1:05", "On the healer", hits("targeted", "WHM")),
      boss("1:07", "On the tank", hits("targeted", "WAR")),
      boss("1:09", "Shared", hits("stack", "@tanks")),
      jobs.WAR("1:00", "Rampart")
    );

    const set = build(p);
    expect(forOf(set, "Rampart")).toEqual(["Raidwide 01:03", "On the tank 01:07", "Shared 01:09"]);
    // an attack is for each use it falls under: it shows in every row, links to the attack
    const item = set.rows[0].cells[2].items[0] as IExportItemCommon;
    expect(item.refId).toBe(p.attackId("Raidwide"));
    expect(set.rows[0].cells[2].disableUnique).toBe(true);
  });

  it("lists for a defensive put on another player the attacks that hit that player", () => {
    const p = play(
      job("WAR"),
      job("WHM"),
      boss("3:01", "On the healer", hits("targeted", "WHM")),
      boss("3:02", "On the tank", hits("targeted", "WAR")),
      jobs.WAR("3:00", "Nascent Flash", target("WHM"))
    );

    const set = build(p);
    expect(forOf(set, "Nascent Flash")).toEqual(["On the healer 03:01"]);
    // the player it is put on is shown with the ability
    expect((set.rows[0].cells[1].items[0] as IExportItemCommon).targetIcon).toBe(p.holders.jobs.get("WHM").job.icon);
  });

  it("says after how many seconds a use is ended by hand, and lists only the attacks up to there", () => {
    const party = [job("PLD"), boss("1:03", "First", aoe), boss("1:12", "Second", aoe)];
    const translate = (key: string, params?: Record<string, unknown>) => `${key} ${JSON.stringify(params)}`;
    const sheet = (p: ReturnType<typeof play>) => new CheatSheetTemplate().buildTable({ ...context(p), translate });

    const whole = sheet(play(...party, jobs.PLD("1:00", "Passage of Arms")));
    expect(texts(whole, "ability")).toEqual([["Passage of Arms"]]);
    expect(texts(whole, "for")).toEqual([["First 01:03", "Second 01:12"]]);

    const ended = sheet(play(...party, jobs.PLD("1:00", "Passage of Arms", endsAfter(5))));
    expect(texts(ended, "ability")).toEqual([['tableview.cheatSheet.endsAfter {"name":"Passage of Arms","seconds":5}']]);
    expect(texts(ended, "for")).toEqual([["First 01:03"]]);
  });

  it("counts a heal ended by hand from the press, as one that is not", () => {
    const forStar = (...mods: ReturnType<typeof endsAfter>[]) =>
      forOf(build(play(job("AST"), boss("1:03", "First", aoe), boss("1:18", "Second", aoe), jobs.AST("1:00", "Earthly Star", ...mods))), "Earthly Star");
    expect(forStar(endsAfter(10))).toEqual(["First 01:03"]);
    expect(forStar(endsAfter(10))).toEqual(forStar());
  });

  it("lists for a heal the attacks from 5 s before to 5 s after it", () => {
    const p = play(
      job("WHM"),
      boss("3:54", "Too early", aoe),
      boss("3:55", "Just before", aoe),
      boss("4:05", "Just after", aoe),
      boss("4:06", "Too late", aoe),
      jobs.WHM("4:00", "Tetragrammaton")
    );

    expect(forOf(build(p), "Tetragrammaton")).toEqual(["Just before 03:55", "Just after 04:05"]);
  });

  it("lists no attack for an ability that is neither a defensive nor a heal", () => {
    const p = play(job("WAR"), boss("0:30", "Raidwide", aoe), jobs.WAR("0:30", "Provoke"), jobs.WAR("0:30", "Infuriate"));

    const set = build(p);
    expect(abilities(set)).toEqual(["Provoke", "Infuriate"]);
    expect(texts(set, "for")).toEqual([[], []]);
  });

  it("leaves out a use of an ability the fight level does not have", () => {
    const p = play(job("WAR"), jobs.WAR("0:30", "Damnation"), jobs.WAR("1:00", "Rampart"));

    expect(abilities(build(p))).toEqual(["Damnation", "Rampart"]);
    // Damnation comes at level 92
    expect(abilities(build(p, { l: 90 }))).toEqual(["Rampart"]);
  });

  it("offers the party as players, tanks first, and starts with the first", () => {
    const p = play(job("WHM"), job("WAR"), jobs.WAR("0:30", "Provoke"));
    const [player, fflogs] = new CheatSheetTemplate().loadOptions(p.holders);

    expect(player.kind).toBe(TableOptionSettingType.Choice);
    expect(player.name).toBe("p");
    expect(player.defaultValue).toBe("WAR");
    expect((player as ChoiceOptionsSetting).options.items.map((i) => i.id)).toEqual(["WAR", "WHM"]);
    expect((player as ChoiceOptionsSetting).options.items[0].icon).toBe(p.holders.jobs.get("WAR").job.icon);
    expect(fflogs.name).toBe("fflogs");
    // no player chosen, or one who left: the first of the party
    expect(abilities(build(p))).toEqual(["Provoke"]);
    expect(abilities(build(p, { p: "gone" }))).toEqual(["Provoke"]);
  });

  it("takes the attacks of the FFLogs source chosen", () => {
    const p = play(job("WAR"), jobs.WAR("1:00", "Reprisal"));
    const add = (name: string, offset: string, fflogsAttackSource: "cast" | "damage") =>
      p.controller.attacks.addBossAttack("", { name, offset, type: DamageType.Magical, fflogsAttackSource } as IBossAbility);
    add("Cast", "1:02", "cast");
    add("Damage", "1:04", "damage");

    expect(forOf(build(p), "Reprisal")).toEqual(["Damage 01:04"]);
    expect(forOf(build(p, { fflogs: true }), "Reprisal")).toEqual(["Cast 01:02"]);
    expect(new CheatSheetTemplate().loadOptions(p.holders)[1].visible).toBe(true);
  });

  it("lists in a phase what is used in it and what is used before it for one of its attacks", () => {
    const p = play(
      job("WAR"),
      boss("0:58", "Last of P1", aoe),
      boss("1:03", "First of P2", aoe),
      jobs.WAR("0:20", "Rampart"),
      jobs.WAR("0:57", "Reprisal"),
      jobs.WAR("0:58", "Provoke"),
      jobs.WAR("1:10", "Infuriate")
    );
    const first = addPhase(p, "0:00", "1:00", "P1");
    const second = addPhase(p, "1:00", "2:00", "P2");

    // Provoke is for no attack: it goes by its start
    expect(abilities(build(p, { ph: first }))).toEqual(["Rampart", "Reprisal", "Provoke"]);
    const set = build(p, { ph: second });
    expect(abilities(set)).toEqual(["Reprisal", "Infuriate"]);
    // it still says every attack the use is for
    expect(forOf(set, "Reprisal")).toEqual(["Last of P1 00:58", "First of P2 01:03"]);
    expect(abilities(build(p, { ph: "all" }))).toEqual(["Rampart", "Reprisal", "Provoke", "Infuriate"]);
  });

  it("is read only", () => {
    const tpl = new CheatSheetTemplate();
    expect(tpl.name).toBe("Cheat sheet");
    expect(tpl.getActions()).toEqual([]);
    expect(tpl.getEditors()).toEqual([]);
  });

  it("titles its picture with the player's name and the plan, else the job's name", () => {
    const p = play(job("WAR"), job("WHM"));
    const tpl = new CheatSheetTemplate();
    const war = p.holders.jobs.get("WAR");

    expect(tpl.imageTitle(context(p, {}, "Week 2"))).toBe(war.translated + " — Week 2");
    war.setActorName("Main Tank");
    expect(tpl.imageTitle(context(p, {}, "Week 2"))).toBe("Main Tank — Week 2");
    expect(tpl.imageTitle(context(p, { p: "WHM" }))).toBe(p.holders.jobs.get("WHM").translated);
  });

  it("has no title of its own for a plan without a party", () => {
    expect(new CheatSheetTemplate().imageTitle(context(play(), {}, "Week 2"))).toBeUndefined();
  });
});
