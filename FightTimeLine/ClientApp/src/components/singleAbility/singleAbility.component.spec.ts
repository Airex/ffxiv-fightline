import { Subject, of } from "rxjs";
import { settings as SETTINGS } from "../../core/Models";
import { SingleAbilityComponent } from "./singleAbility.component";
import { SidepanelParams } from "../sidepanel/ISidePanelComponent";

describe("SingleAbilityComponent", () => {
  let saved: Record<string, unknown>;
  let refresh: Subject<void>;
  let lang: Subject<unknown>;
  let dispatch: jest.Mock;
  let loads: number;

  const attackAt = (id: string, ms: number) => ({ id, startAsNumber: ms, offset: "x", attack: { name: id }, isForFfLogs: () => true });

  const create = (mode: "default" | "table" = "default") => {
    const usage = {
      id: "u",
      offset: "00:10",
      startAsNumber: 10_000,
      calculatedDuration: 10,
      ability: {
        id: "row",
        translated: "Rampart",
        isStance: false,
        isDef: true,
        isHeal: false,
        isSelfDamage: false,
        isPartyDamage: false,
        job: { id: "pld", job: { icon: "pld.png" }, translated: "Paladin", actorName: "" },
        ability: { icon: "i.png", xivDbId: 7531, xivDbType: "action", settings: [SETTINGS.note, SETTINGS.target] },
      },
      getSettingData: (name: string) => (name in saved ? { name, value: saved[name] } : undefined),
      getSetting: (name: string) => [SETTINGS.note, SETTINGS.target].find(s => s.name === name),
      checkCoversDate: () => false,
    };
    const attacks = [attackAt("before", 5_000), attackAt("in", 15_000), attackAt("after", 25_000)];
    const visStorage = {
      holders: {
        jobs: { getAll: () => [], get: () => undefined },
        itemUsages: { getByAbility: () => [usage] },
        bossAttacks: { filter: (f: (a: unknown) => boolean) => attacks.filter(f) },
        abilities: { getByParentId: () => [] },
      },
      presenter: { language: "en", filter: { attacks: {} } },
    };
    const xivapi = { loadDescription: () => { loads++; return of({ Description_en: "Reduces\n\ndamage" }); } };
    const sanitizer = { bypassSecurityTrustHtml: (v: string) => v };
    const data = { items: [usage], mode, refresh } as unknown as SidepanelParams;
    return new SingleAbilityComponent(
      visStorage as never, xivapi as never, sanitizer as never, { dispatch } as never, data, { onLangChange: lang } as never
    );
  };

  beforeEach(() => {
    saved = { note: "old" };
    refresh = new Subject();
    lang = new Subject();
    dispatch = jest.fn();
    loads = 0;
  });

  it("does not put the saved settings back over what is being typed", () => {
    const component = create();
    component.form.controls["note"].setValue("typed");
    expect(component.modified).toBe(true);

    saved = { note: "changed elsewhere" };
    refresh.next();

    expect(component.form.controls["note"].value).toBe("typed");
  });

  it("puts back what the plan has on Cancel", () => {
    const component = create();
    component.form.controls["note"].setValue("typed");
    component.revert();
    expect(component.form.controls["note"].value).toBe("old");
    expect(component.modified).toBe(false);
  });

  it("saves every setting", () => {
    const component = create();
    component.form.controls["note"].setValue("typed");
    component.saveSettings();
    expect(dispatch).toHaveBeenCalledWith("abilitySaveSettings", {
      id: "u",
      settings: [{ name: "note", value: "typed" }, { name: "target", value: "" }],
    });
    expect(component.modified).toBe(false);
  });

  it("cannot be changed in a table", () => {
    expect(create("table").form.disabled).toBe(true);
  });

  it("names the settings it knows in the language of the page", () => {
    expect(create().fields.map(f => f.label)).toEqual([
      "component.singleAbility.setting.note",
      "component.singleAbility.setting.target",
    ]);
  });

  it("lists the attacks that land while it is active, and selects one as an attack", () => {
    const component = create();
    expect(component.covered.map(a => a.id)).toEqual(["in"]);
    component.selectAttack("in");
    expect(dispatch).toHaveBeenCalledWith("similarClick", "in");
  });

  it("loads the description once, not on every change of the plan", () => {
    const component = create();
    refresh.next();
    refresh.next();
    expect(loads).toBe(1);
    expect(component.description).toBe("Reduces<br />damage");
  });

  it("stops listening for the language when it is let go", () => {
    const component = create();
    component.ngOnDestroy();
    expect(lang.observed).toBe(false);
    expect(refresh.observed).toBe(false);
  });
});
