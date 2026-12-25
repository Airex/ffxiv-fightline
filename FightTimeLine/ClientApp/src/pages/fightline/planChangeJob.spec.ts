import { createController, createHolders } from "../../tests/testFunctions";
import { defaultStats } from "../../Jobs/FFXIV/defaults";
import { createMember, createParty, setMemberJob } from "../../core/Parties";
import { PresenterManager } from "../../core/PresentationManager";
import { ChangeJobDialogData, ChangeJobResult } from "../../dialogs/changeJobDialog/changeJob.model";
import { LocalStorageService } from "../../services/LocalStorageService";
import { FFXIVJobRegistryService } from "../../services/jobregistry-ffxiv.service";
import { changeJob } from "./planChangeJob";

function setUp(answer: (data: ChangeJobDialogData) => ChangeJobResult | undefined) {
  localStorage.setItem("lang", "en");
  const holders = createHolders();
  const presenter = new PresenterManager(new LocalStorageService());
  const controller = createController(holders, { presenter });
  const registry = new FFXIVJobRegistryService();
  controller.party.addJob("war", "WAR", "Bob");
  const place = (name: string, at: any) => controller.uses.addClassAbility(null, holders.abilities.getByParentAndAbility("war", name), at, false);
  place("Rampart", "0:10");
  place("Holmgang", "0:30");
  place("Inner Release", "0:05");
  const bob = setMemberJob(createMember("bob", "WAR"), "PLD", { hp: 222222 }, "manual");
  const parties = { version: 1, parties: [createParty("Static", [bob])] };
  const host = {
    controller, holders, presenter, registry,
    storage: { getObject: () => parties as any, setObject: jest.fn() },
    dialogService: { openChangeJob: jest.fn(async (data: ChangeJobDialogData) => answer(data)) },
    notification: { showJobChanged: jest.fn() },
  };
  return { host, holders, controller, registry, presenter };
}

const suggested = (job: string) => (data: ChangeJobDialogData) => ({ job, counterparts: data.counterparts(job) });

describe("changeJob", () => {
  afterEach(() => localStorage.clear());

  it("makes the change chosen in the dialog, and says what became of the uses", async () => {
    const { host, holders, controller } = setUp(suggested("PLD"));

    expect(await changeJob(host, "war")).toBe(true);

    expect(holders.jobs.get("war").job.name).toBe("PLD");
    expect(holders.itemUsages.getAll().map((u) => u.ability.ability.name).sort()).toEqual(["Hallowed Ground", "Rampart"]);
    expect(host.notification.showJobChanged).toHaveBeenCalledWith("Warrior", "Paladin", { carried: 2, leftOut: 1 });
    controller.history.undo();
    expect(holders.jobs.get("war").job.name).toBe("WAR");
  });

  it("takes the stats a saved party has for the player on the new job, else the defaults", async () => {
    const party = setUp(suggested("PLD"));
    await changeJob(party.host, "war");
    const pld = defaultStats(party.registry.getJob("PLD"), 100);
    expect(party.holders.jobs.get("war").storedStats).toEqual({ ...pld, hp: 222222 });

    const none = setUp(suggested("GNB"));
    await changeJob(none.host, "war");
    expect(none.holders.jobs.get("war").storedStats).toEqual(defaultStats(none.registry.getJob("GNB"), 100));
  });

  it("changes nothing when the dialog is cancelled, for a player who is gone or on a view-only plan", async () => {
    const cancelled = setUp(() => undefined);
    expect(await changeJob(cancelled.host, "war")).toBe(false);
    expect(await changeJob(cancelled.host, "gone")).toBe(false);
    expect(cancelled.host.dialogService.openChangeJob).toHaveBeenCalledTimes(1);
    expect(cancelled.controller.history.canUndo).toBe(true);
    expect(cancelled.holders.jobs.get("war").job.name).toBe("WAR");

    // somebody else removed the player while the dialog was open
    const removed = setUp((data) => {
      removed.controller.party.removeJob("war");
      return suggested("PLD")(data);
    });
    expect(await changeJob(removed.host, "war")).toBe(false);

    const viewOnly = setUp((data) => {
      viewOnly.controller.history.viewOnly = true;
      return suggested("PLD")(data);
    });
    expect(await changeJob(viewOnly.host, "war")).toBe(false);
    expect(viewOnly.holders.jobs.get("war").job.name).toBe("WAR");
    [cancelled, removed, viewOnly].forEach((p) => expect(p.host.notification.showJobChanged).not.toHaveBeenCalled());
  });
});
