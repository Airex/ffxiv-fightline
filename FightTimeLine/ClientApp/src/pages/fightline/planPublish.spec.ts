import { createController, createHolders } from "../../tests/testFunctions";
import { of } from "rxjs";
import { IFight } from "../../core/Models";
import { PublishDialogData } from "../../dialogs/publishDialog/publish.model";
import { confirmPrivatePublish, openGallery, openPublish, PublishHost } from "./planPublish";

describe("Menu → Publish", () => {
  const openWith = async (fight: Partial<IFight> | undefined, user: string | null = "Alice") => {
    const holders = createHolders();
    const controller = createController(holders);
    controller.party.addJob("war", "WAR", "Alice Warrior", undefined, false);
    controller.updateFight(fight as IFight);
    controller.updateBoss({ id: "t1", name: "Template", userName: "", ref: 1079, data: "", isPrivate: false, game: "ffxiv" });
    const fightService = {
      getPublishedFrom: jest.fn(() => of(null)),
      getFight: jest.fn(() => of({ data: '{"level":90}' })),
      publishPlan: jest.fn(() => of({ id: "p1" })),
      unpublishPlan: jest.fn(() => of(undefined)),
    };
    const openPublishDialog = jest.fn((_data: PublishDialogData) => Promise.resolve());
    const confirm = jest.fn(() => Promise.resolve(false));
    await openPublish({
      controller: () => controller,
      fightId: () => "f1",
      fightService: fightService as unknown as PublishHost["fightService"],
      dialogService: { openPublish: openPublishDialog, confirm },
      username: () => user,
    });
    return { data: openPublishDialog.mock.calls[0][0], fightService, confirm, holders, controller };
  };

  beforeEach(() => localStorage.setItem("lang", "en"));
  afterEach(() => localStorage.clear());

  it("opens the dialog with the plan's name, its fight and the user", async () => {
    const { data } = await openWith({ id: "f1", name: "My plan", isDraft: false });
    expect(data).toMatchObject({ planName: "My plan", reference: 1079, user: "Alice" });
    expect(data.link("p1")).toBe(location.origin + "/p1");
  });

  it("has nothing to ask of the server for a draft and a plan never saved", async () => {
    expect((await openWith({ id: "f1", name: "", isDraft: true })).data.api).toBeNull();
    expect((await openWith(undefined)).data.api).toBeNull();
    expect((await openWith({ id: "f1", isDraft: false }, null)).data.user).toBeNull();
  });

  it("asks the server about this plan and its copy", async () => {
    const { data, fightService } = await openWith({ id: "f1", isDraft: false });
    await data.api.source();
    expect(fightService.getPublishedFrom).toHaveBeenCalledWith("f1");
    expect(await data.api.copy("p1")).toEqual({ level: 90 });
    expect(fightService.getFight).toHaveBeenCalledWith("p1");
    await data.api.unpublish("p1");
    expect(fightService.unpublishPlan).toHaveBeenCalledWith("p1");
  });

  it("takes the plan as it is when it is asked for, with changes nobody saved", async () => {
    const { data, controller } = await openWith({ id: "f1", isDraft: false });
    controller.party.addJob("whm", "WHM", undefined, undefined, false);

    const plan = data.plan();

    expect(plan.fight).toBe("f1");
    expect(plan.data.jobs.map((j) => j.name)).toEqual(["WAR", "WHM"]);
    expect(plan.summary.jobs).toEqual(["WAR", "WHM"]);
    // its place among the commands is the plan's own
    expect(plan.data.seq).toBeUndefined();
  });

  it("asks before a plan from a private report is published, each time, and not for another", async () => {
    const { data, confirm, holders } = await openWith({ id: "f1", isDraft: false });
    expect(await data.mayPublish()).toBe(true);
    expect(confirm).not.toHaveBeenCalled();

    holders.fromPrivateReport = true;
    expect(await data.mayPublish()).toBe(false);
    expect(await data.mayPublish()).toBe(false);
    expect(confirm.mock.calls).toEqual(Array(2).fill([
      "fightline.privateReport.publishTitle", "fightline.privateReport.publishText", "fightline.privateReport.publishOk",
    ]));
    expect(await confirmPrivatePublish(true, { confirm: () => Promise.resolve(true) })).toBe(true);
  });
});

it("opens Published plans in a new tab", () => {
  const open = jest.fn();
  openGallery(open);
  expect(open).toHaveBeenCalledWith("/gallery", "_blank");
});
