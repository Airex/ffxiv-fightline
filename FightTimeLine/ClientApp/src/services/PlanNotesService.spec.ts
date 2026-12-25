import { LocalStorageService } from "./LocalStorageService";
import { notesHash, PlanNotesService, READ_NOTES_MAX } from "./PlanNotesService";

const KEY = "notes_read";

describe("the notes this device has read", () => {
  let service: PlanNotesService;
  let plan: string;
  const create = () => {
    const made = new PlanNotesService(new LocalStorageService(), {} as never);
    made.planId = () => plan;
    return made;
  };
  const stored = () => JSON.parse(localStorage.getItem(KEY)) as [string, string][];

  beforeEach(() => {
    localStorage.clear();
    plan = "p1";
    service = create();
  });
  afterEach(() => localStorage.clear());

  it("are known by plan, and read only as they were shown", () => {
    expect([service.known, service.isRead("Text")]).toEqual([false, false]);
    service.markRead("Text");
    expect([service.known, service.isRead("Text"), service.isRead("Texts")]).toEqual([true, true, false]);

    // the next visit, and another plan
    service = create();
    expect([service.known, service.isRead("Text")]).toEqual([true, true]);
    plan = "p2";
    expect([service.known, service.isRead("Text")]).toEqual([false, false]);
  });

  it("are kept as a short hash by the plan's id, however the id is written", () => {
    plan = "AB-1";
    service.markRead("Secret strategy");
    expect(stored()).toEqual([["ab-1", notesHash("Secret strategy")]]);
    expect(notesHash("Secret strategy").length).toBeLessThan(16);
    plan = "ab-1";
    expect(service.isRead("Secret strategy")).toBe(true);
  });

  it("are not kept for a page without a plan", () => {
    plan = "";
    service.markRead("Text");
    expect(localStorage.getItem(KEY)).toBeNull();
    expect(service.known).toBe(false);
  });

  it("are remembered for the 200 plans read last", () => {
    expect(READ_NOTES_MAX).toBe(200);
    for (let i = 0; i < 200; i++) {
      plan = "plan" + i;
      service.markRead("Text");
    }
    // the first is read again: the second is now the one read longest ago
    plan = "plan0";
    service.markRead("Text");
    plan = "one more";
    service.markRead("Text");

    expect(stored()).toHaveLength(200);
    const known = (id: string) => {
      plan = id;
      return service.known;
    };
    expect([known("plan0"), known("plan1"), known("plan2"), known("one more")]).toEqual([true, false, true, true]);
  });

  it("keeps what another tab read meanwhile", () => {
    service.markRead("Text");
    const other = create();
    other.planId = () => "p2";
    other.markRead("Other");
    service.markRead("Text 2");
    expect(stored().map(([id]) => id)).toEqual(["p2", "p1"]);
  });

  it("go on with the plan under the id it is saved as, unless they were not read", () => {
    service.carry("p1", "p2");
    expect(localStorage.getItem(KEY)).toBeNull();

    service.markRead("Text");
    service.carry("p1", "P1");
    expect(stored()).toHaveLength(1);
    service.carry("p1", "p2");
    plan = "p2";
    expect(service.isRead("Text")).toBe(true);
  });

  it("start again when the storage has something else", () => {
    for (const broken of ["{}", "5", "[1, null, [\"p1\"], [\"p1\", 2]]", "no JSON"]) {
      localStorage.setItem(KEY, broken);
      expect(create().known).toBe(false);
    }
  });
});

describe("the notes being written", () => {
  const create = (answer = true) => {
    const confirm = jest.fn(() => Promise.resolve(answer));
    return { confirm, service: new PlanNotesService(new LocalStorageService(), { confirm } as never) };
  };

  it("go without a question while nothing was typed", async () => {
    const { confirm, service } = create();
    expect(await service.leave()).toBe(true);
    service.draft = { text: "Text", base: "Text" };
    expect(service.unsaved).toBe(false);
    expect(await service.leave()).toBe(true);
    expect(service.draft).toBeNull();
    expect(confirm).not.toHaveBeenCalled();
  });

  it("are asked about when they are not saved: they go on a yes, and stay on a no", async () => {
    const no = create(false);
    no.service.draft = { text: "Typed", base: "" };
    expect(no.service.unsaved).toBe(true);
    expect(await no.service.leave()).toBe(false);
    expect(no.confirm).toHaveBeenCalledWith("notes.leave.title", "notes.leave.content", "notes.leave.ok");
    expect(no.service.draft.text).toBe("Typed");

    const yes = create();
    yes.service.draft = { text: "Typed", base: "" };
    expect(await yes.service.leave()).toBe(true);
    expect(yes.service.draft).toBeNull();
  });

  it("are asked about once at a time, and again the next time", async () => {
    const { confirm, service } = create(false);
    service.draft = { text: "Typed", base: "" };
    expect(await Promise.all([service.leave(), service.leave()])).toEqual([false, false]);
    expect(confirm).toHaveBeenCalledTimes(1);
    await service.leave();
    expect(confirm).toHaveBeenCalledTimes(2);
  });

  it("go with the page", () => {
    const { service } = create();
    service.planId = () => "p1";
    service.canChange = () => true;
    service.draft = { text: "Typed", base: "" };
    service.closed();
    expect([service.planId(), service.canChange(), service.unsaved]).toEqual(["", false, false]);
  });
});
