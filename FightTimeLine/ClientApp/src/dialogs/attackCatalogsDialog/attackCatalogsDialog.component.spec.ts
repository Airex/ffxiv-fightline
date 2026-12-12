import { ChangeDetectorRef } from "@angular/core";
import { TranslateService } from "@ngx-translate/core";
import { NzModalRef } from "ng-zorro-antd/modal";
import { of, throwError } from "rxjs";
import { IAttackCatalog, IAttackCatalogSummary, MAX_PICKED } from "../../core/AttackCatalogs";
import { DamageType, IBossAbility } from "../../core/Models";
import { AttackCatalogService } from "../../services/AttackCatalogService";
import { IAuthenticationService } from "../../services/authentication/authentication.service-interface";
import { DialogService } from "../../services/DialogService";
import { IFightService } from "../../services/fight/fight.service-interface";
import { IGameService } from "../../services/game.service-interface";
import { ScreenNotificationsService } from "../../services/ScreenNotificationsService";
import { AttackCatalogsData } from "./attackCatalogs.model";
import { AttackCatalogsDialogComponent } from "./attackCatalogsDialog.component";

describe("AttackCatalogsDialogComponent", () => {
  const zones = [
    { id: 50, name: "Savage", brackets: { min: 8 }, encounters: [{ id: 93, name: "Bahamut" }, { id: 94, name: "Twintania" }] },
  ];
  const plan: IBossAbility[] = [
    { name: "Akh Morn", offset: "01:00", type: DamageType.Magical, rawDamage: 100000 },
    { name: "Akh Morn", offset: "02:00", type: DamageType.Magical, rawDamage: 120000 },
    { name: "Gigaflare", offset: "03:00", type: DamageType.Magical },
  ];

  let server: IAttackCatalog[];
  let picked: string[];
  let dialogRef: { destroy: jest.Mock };
  let fights: { getCatalogs: jest.Mock; getCatalog: jest.Mock; saveCatalog: jest.Mock; removeCatalogs: jest.Mock };
  let catalogs: { picked: jest.Mock; setPicked: jest.Mock; sources: jest.Mock; remember: jest.Mock; forget: jest.Mock };
  let confirm: jest.Mock;
  let openCatalogAttack: jest.Mock;
  let notification: { warn: jest.Mock; success: jest.Mock; info: jest.Mock; error: jest.Mock };
  let setBoss: jest.Mock;

  const stored = (id: string, name: string, more: Partial<IAttackCatalog> = {}): IAttackCatalog => ({
    id, name, owner: "Alice", isPrivate: false, game: "ffxiv", ref: 93, mine: false, attacks: [{ name: "Akh Morn", type: DamageType.Magical }], ...more,
  });

  const summaries = (): IAttackCatalogSummary[] =>
    server.map((c) => ({
      id: c.id, name: c.name, owner: c.owner, isPrivate: c.isPrivate, game: c.game, ref: c.ref,
      attackCount: c.attacks.length, mine: !!c.mine, canRemove: !!c.mine,
    }));

  function open(data: Partial<AttackCatalogsData> = {}, signedIn = true) {
    const dialog = new AttackCatalogsDialogComponent(
      dialogRef as unknown as NzModalRef<AttackCatalogsDialogComponent, void>,
      { bossRef: 93, planAttacks: plan, fromPrivateReport: false, setBoss, ...data },
      fights as unknown as IFightService,
      { name: "ffxiv", dataService: { getZones: () => of(zones) } } as unknown as IGameService,
      { authenticated: signedIn } as IAuthenticationService,
      catalogs as unknown as AttackCatalogService,
      { confirm, openCatalogAttack } as unknown as DialogService,
      notification as unknown as ScreenNotificationsService,
      { instant: (key: string) => key } as unknown as TranslateService,
      { markForCheck: jest.fn() } as unknown as ChangeDetectorRef
    );
    dialog.ngOnInit();
    return dialog;
  }

  beforeEach(() => {
    server = [stored("a1", "Alice's"), stored("m1", "Mine", { owner: "Bob", mine: true, isPrivate: true })];
    picked = [];
    dialogRef = { destroy: jest.fn() };
    fights = {
      getCatalogs: jest.fn(() => of(summaries())),
      getCatalog: jest.fn((id: string) => {
        const found = server.find((c) => c.id === id);
        return found ? of(found) : throwError(() => ({ status: 404 }));
      }),
      saveCatalog: jest.fn((catalog: IAttackCatalog) => {
        const saved = { ...catalog, id: catalog.id || "new1", owner: "Bob", mine: true };
        server = [...server.filter((c) => c.id !== saved.id), saved];
        return of(saved);
      }),
      removeCatalogs: jest.fn((ids: string[]) => {
        server = server.filter((c) => !ids.includes(c.id));
        return of(ids.length);
      }),
    };
    catalogs = {
      picked: jest.fn(() => picked),
      setPicked: jest.fn((_: number, id: string, on: boolean) => {
        picked = on ? [...picked, id] : picked.filter((p) => p !== id);
        return picked;
      }),
      sources: jest.fn(() => Promise.resolve([])),
      remember: jest.fn(),
      forget: jest.fn(),
    };
    confirm = jest.fn(() => Promise.resolve(true));
    openCatalogAttack = jest.fn(() => Promise.resolve(undefined));
    notification = { warn: jest.fn(), success: jest.fn(), info: jest.fn(), error: jest.fn() };
    setBoss = jest.fn();
  });

  it("lists the catalogs of the plan's boss, the user's own first, and shows the first one", () => {
    const dialog = open();

    expect(fights.getCatalogs).toHaveBeenCalledWith(93, false);
    expect(dialog.boss).toEqual({ id: 93, name: "Bahamut", zone: "Savage" });
    expect(dialog.rows.map((r) => r.name)).toEqual(["Mine", "Alice's"]);
    expect(dialog.draft).toEqual(expect.objectContaining({ id: "m1", name: "Mine", mine: true }));
    expect(dialog.attacks.map((a) => a.name)).toEqual(["Akh Morn"]);
    expect(dialog.dirty).toBe(false);
  });

  it("lets a plan without a boss choose one, and tells the plan", () => {
    const dialog = open({ bossRef: 0 });
    expect(dialog.boss).toBeNull();
    expect(fights.getCatalogs).not.toHaveBeenCalled();
    dialog.onBossQuery("twin");
    expect(dialog.zones[0].encounters.map((e) => e.name)).toEqual(["Twintania"]);

    dialog.chooseBoss(dialog.zones[0], dialog.zones[0].encounters[0]);

    expect(setBoss).toHaveBeenCalledWith(94);
    expect(dialog.boss).toEqual({ id: 94, name: "Twintania", zone: "Savage" });
    expect(fights.getCatalogs).toHaveBeenCalledWith(94, false);
  });

  // a boss chosen by mistake stayed the plan's boss until the plan was opened again
  it("chooses another boss for a plan that has one, and shows that boss's catalogs", async () => {
    const dialog = open();
    expect(dialog.pickingBoss).toBe(false);
    expect(dialog.draft.id).toBe("m1");

    await dialog.changeBoss();
    expect(dialog.pickingBoss).toBe(true);
    expect(dialog.zones[0].encounters.map((e) => e.name)).toEqual(["Bahamut", "Twintania"]);
    server = [stored("t1", "Twintania's", { ref: 94 })];

    dialog.chooseBoss(dialog.zones[0], dialog.zones[0].encounters[1]);

    expect(setBoss).toHaveBeenCalledWith(94);
    expect(dialog.pickingBoss).toBe(false);
    expect(dialog.boss).toEqual({ id: 94, name: "Twintania", zone: "Savage" });
    expect(fights.getCatalogs).toHaveBeenLastCalledWith(94, false);
    expect(dialog.rows.map((r) => r.name)).toEqual(["Twintania's"]);
    expect(dialog.draft.id).toBe("t1");
  });

  it("keeps the boss when the list is left, or the same boss is chosen again", async () => {
    const dialog = open();

    await dialog.changeBoss();
    dialog.keepBoss();
    expect(dialog.pickingBoss).toBe(false);

    await dialog.changeBoss();
    dialog.chooseBoss(dialog.zones[0], dialog.zones[0].encounters[0]);

    expect(dialog.pickingBoss).toBe(false);
    expect(setBoss).not.toHaveBeenCalled();
    expect(fights.getCatalogs).toHaveBeenCalledTimes(1);
    expect(dialog.draft.id).toBe("m1");
  });

  it("asks before another boss is chosen while a catalog has changes that are not saved", async () => {
    confirm.mockResolvedValue(false);
    const dialog = open();
    dialog.draft.name = "Changed";

    await dialog.changeBoss();
    expect(dialog.pickingBoss).toBe(false);

    confirm.mockResolvedValue(true);
    await dialog.changeBoss();
    expect(dialog.pickingBoss).toBe(true);
  });

  it("picks a catalog for the boss and reads its attacks at once", () => {
    const dialog = open();

    dialog.togglePick(dialog.rows[1]);

    expect(catalogs.setPicked).toHaveBeenCalledWith(93, "a1", true);
    expect(catalogs.sources).toHaveBeenCalledWith(93);
    expect(dialog.rows.map((r) => r.picked)).toEqual([false, true]);

    dialog.togglePick(dialog.rows[1]);
    expect(catalogs.setPicked).toHaveBeenLastCalledWith(93, "a1", false);
    expect(dialog.rows.map((r) => r.picked)).toEqual([false, false]);
  });

  it("picks no more catalogs than can be read for a boss", () => {
    server = Array.from({ length: MAX_PICKED + 1 }, (_, i) => stored("c" + i, "Catalog " + i));
    picked = server.slice(0, MAX_PICKED).map((c) => c.id);
    const dialog = open();

    dialog.togglePick(dialog.rows[MAX_PICKED]);

    expect(catalogs.setPicked).not.toHaveBeenCalled();
    expect(notification.warn).toHaveBeenCalled();
  });

  it("finds catalogs by name or owner", () => {
    const dialog = open();

    dialog.onQuery("alice");

    expect(dialog.rows.map((r) => r.name)).toEqual(["Alice's"]);
  });

  it("makes a catalog of the plan's attacks: private, named after the boss, saved as the user's own", async () => {
    const dialog = open();

    await dialog.newFromPlan();
    expect(dialog.draft).toEqual(expect.objectContaining({ name: "Bahamut", isPrivate: true, mine: true }));
    expect(dialog.draft.id).toBeUndefined();
    expect(dialog.attacks.map((a) => a.name)).toEqual(["Akh Morn", "Gigaflare"]);
    expect(dialog.dirty).toBe(true);

    await dialog.save();

    expect(fights.saveCatalog).toHaveBeenCalledWith(expect.objectContaining({ name: "Bahamut", isPrivate: true, game: "ffxiv", ref: 93 }));
    expect(fights.saveCatalog.mock.calls[0][0].id).toBeUndefined();
    expect(dialog.draft.id).toBe("new1");
    expect(dialog.dirty).toBe(false);
    expect(catalogs.remember).toHaveBeenCalledWith(expect.objectContaining({ id: "new1" }));
    expect(notification.success).toHaveBeenCalled();
    expect(dialog.rows.map((r) => r.name)).toEqual(["Bahamut", "Mine", "Alice's"]);
  });

  it("does not offer a new catalog to a plan without named attacks, or to someone not signed in", async () => {
    expect(open({ planAttacks: [{ offset: "00:10" } as IBossAbility]}).canMake).toBe(false);
    const visitor = open({}, false);
    expect(visitor.canMake).toBe(false);

    await visitor.newFromPlan();
    expect(visitor.draft.id).toBe("m1");
  });

  it("says what stops a save before asking the server", async () => {
    const dialog = open();
    await dialog.newFromPlan();
    dialog.draft.name = "  ";

    await dialog.save();

    expect(dialog.problem).toBe("nameRequired");
    expect(fights.saveCatalog).not.toHaveBeenCalled();
  });

  it("shows the reason the server gives when it refuses a catalog", async () => {
    fights.saveCatalog.mockReturnValue(throwError(() => ({ status: 400, error: { problem: "tooManyCatalogs" } })));
    const dialog = open();
    await dialog.newFromPlan();

    await dialog.save();

    expect(dialog.problem).toBe("tooManyCatalogs");
    expect(dialog.saving).toBe(false);
    expect(dialog.draft.id).toBeUndefined();
  });

  it("changes the user's own catalog: its name, its attacks, what the plan adds", async () => {
    const dialog = open();
    expect(dialog.missing).toBe(1);

    dialog.addMissing();
    expect(dialog.attacks.map((a) => a.name)).toEqual(["Akh Morn", "Gigaflare"]);
    expect(dialog.missing).toBe(0);
    dialog.removeAttack(0);
    dialog.draft.name = "Mine, renamed";
    expect(dialog.dirty).toBe(true);

    await dialog.save();

    expect(fights.saveCatalog).toHaveBeenCalledWith(expect.objectContaining({ id: "m1", name: "Mine, renamed", attacks: [expect.objectContaining({ name: "Gigaflare" })] }));
    expect(dialog.dirty).toBe(false);
  });

  it("changes an attack of the user's catalog in the attack dialog, and saves what it returns", async () => {
    server = [stored("m1", "Mine", { owner: "Bob", mine: true, attacks: [
      { name: "Akh Morn", type: DamageType.Magical, hitPattern: "raidwide", tags: ["Party"] },
      { name: "Gigaflare", type: DamageType.Magical, hitPattern: "raidwide" },
    ] })];
    const dialog = open();
    openCatalogAttack.mockResolvedValue({ name: "Akh Morn", type: DamageType.Magical, hitPattern: "raidwide", tags: ["Party"], rawDamage: 180000 });

    await dialog.editAttack(0);

    // the dialog gets the attack, the tags in use, and no plan attacks to fill an existing attack in from
    expect(openCatalogAttack).toHaveBeenCalledWith(expect.objectContaining({ name: "Akh Morn" }), { tags: ["Party"], planAttacks: [] });
    expect(dialog.draft.attacks.map((a) => [a.name, a.rawDamage])).toEqual([["Akh Morn", 180000], ["Gigaflare", undefined]]);
    expect(dialog.dirty).toBe(true);

    await dialog.save();
    expect(fights.saveCatalog.mock.calls[0][0].attacks[0]).toEqual(expect.objectContaining({ rawDamage: 180000 }));
  });

  it("changes nothing when the attack dialog is cancelled", async () => {
    const dialog = open();

    await dialog.editAttack(0);
    await dialog.newAttack();

    expect(dialog.dirty).toBe(false);
    expect(dialog.attacks).toHaveLength(1);
  });

  it("adds an attack that is in no plan, offering the plan's attacks to fill it in from", async () => {
    const dialog = open();
    openCatalogAttack.mockResolvedValue({ name: "Twin Fury", type: DamageType.Physical, hitPattern: "targeted", hitTargets: ["@target"] });

    await dialog.newAttack();

    expect(openCatalogAttack).toHaveBeenCalledWith(null, { tags: [], planAttacks: plan });
    expect(dialog.attacks.map((a) => a.name)).toEqual(["Akh Morn", "Twin Fury"]);
    expect(dialog.dirty).toBe(true);
  });

  it("keeps each attack once when one is changed into another the catalog has", async () => {
    server = [stored("m1", "Mine", { owner: "Bob", mine: true, attacks: [
      { name: "Akh Morn", type: DamageType.Magical, hitPattern: "raidwide" },
      { name: "Akh Morn", type: DamageType.Magical, hitPattern: "stack", hitTargets: ["@tanks"] },
    ] })];
    const dialog = open();
    openCatalogAttack.mockResolvedValue({ name: "Akh Morn", type: DamageType.Magical, hitPattern: "raidwide", rawDamage: 5 });

    await dialog.editAttack(1);

    expect(dialog.draft.attacks).toEqual([{ name: "Akh Morn", type: DamageType.Magical, hitPattern: "raidwide", rawDamage: 5 }]);
    expect(notification.info).toHaveBeenCalled();
  });

  it("does not put an attack into another catalog than the one it was opened from", async () => {
    const dialog = open();
    let answer: (attack: unknown) => void;
    openCatalogAttack.mockReturnValue(new Promise((resolve) => (answer = resolve)));

    const editing = dialog.editAttack(0);
    await dialog.select(dialog.rows[1]);
    answer({ name: "Late", hitPattern: "raidwide" });
    await editing;

    expect(dialog.draft.id).toBe("a1");
    expect(dialog.attacks.map((a) => a.name)).toEqual(["Akh Morn"]);
  });

  it("does not open the attack dialog on somebody else's catalog", async () => {
    const dialog = open();
    await dialog.select(dialog.rows[1]);

    await dialog.editAttack(0);
    await dialog.newAttack();

    expect(openCatalogAttack).not.toHaveBeenCalled();
    expect(dialog.canAddAttack).toBe(false);
  });

  it("does not change somebody else's catalog, and saves a copy as the user's own", async () => {
    const dialog = open();
    await dialog.select(dialog.rows[1]);
    expect(dialog.draft).toEqual(expect.objectContaining({ id: "a1", mine: false }));
    expect(dialog.missing).toBe(0);

    dialog.removeAttack(0);
    dialog.addMissing();
    await dialog.save();
    expect(dialog.attacks).toHaveLength(1);
    expect(fights.saveCatalog).not.toHaveBeenCalled();

    dialog.copy();
    expect(dialog.draft).toEqual(expect.objectContaining({ name: "Alice's", isPrivate: true, mine: true }));
    expect(dialog.draft.id).toBeUndefined();
    await dialog.save();
    expect(fights.saveCatalog.mock.calls[0][0].id).toBeUndefined();
    expect(server.map((c) => c.id).sort()).toEqual(["a1", "m1", "new1"]);
  });

  it("asks before attacks of a private report are published, and only then", async () => {
    confirm.mockResolvedValue(false);
    const dialog = open({ fromPrivateReport: true });
    await dialog.newFromPlan();

    await dialog.save();
    expect(confirm).not.toHaveBeenCalled();
    expect(fights.saveCatalog).toHaveBeenCalledTimes(1);

    dialog.draft.isPrivate = false;
    await dialog.save();
    expect(confirm).toHaveBeenCalledWith(
      "dialog.attackCatalogs.privateReport.title", "dialog.attackCatalogs.privateReport.text", "dialog.attackCatalogs.privateReport.ok");
    expect(fights.saveCatalog).toHaveBeenCalledTimes(1);

    confirm.mockResolvedValue(true);
    await dialog.save();
    expect(fights.saveCatalog).toHaveBeenCalledTimes(2);
  });

  it("asks before changes that are not saved are dropped", async () => {
    confirm.mockResolvedValue(false);
    const dialog = open();
    dialog.draft.name = "Changed";

    await dialog.select(dialog.rows[1]);
    await dialog.close();
    expect(dialog.draft.id).toBe("m1");
    expect(dialogRef.destroy).not.toHaveBeenCalled();

    confirm.mockResolvedValue(true);
    await dialog.select(dialog.rows[1]);
    expect(dialog.draft.id).toBe("a1");
    await dialog.close();
    expect(dialogRef.destroy).toHaveBeenCalled();
    expect(confirm).toHaveBeenCalledTimes(3);
  });

  it("removes the user's catalog, unpicks it and shows what is left", () => {
    const dialog = open();
    expect(dialog.canRemove).toBe(true);

    dialog.remove();

    expect(fights.removeCatalogs).toHaveBeenCalledWith(["m1"]);
    expect(catalogs.forget).toHaveBeenCalledWith(93, "m1");
    expect(dialog.rows.map((r) => r.name)).toEqual(["Alice's"]);
    expect(dialog.draft.id).toBe("a1");
    expect(dialog.canRemove).toBe(false);
  });

  it("says when the catalogs, or one of them, could not be loaded, and tries again", () => {
    fights.getCatalogs.mockReturnValueOnce(throwError(() => ({ status: 500 })));
    const dialog = open();
    expect(dialog.listState).toBe("error");

    fights.getCatalog.mockReturnValueOnce(throwError(() => ({ status: 500 })));
    dialog.loadList();
    expect(dialog.listState).toBe("loaded");
    expect(dialog.detailState).toBe("error");

    dialog.retry();
    expect(dialog.detailState).toBe("loaded");
    expect(dialog.draft.name).toBe("Mine");
  });

  it("offers a picked catalog as it is when it is shown", () => {
    picked = ["m1"];

    open();

    expect(catalogs.remember).toHaveBeenCalledWith(expect.objectContaining({ id: "m1" }));
  });
});
