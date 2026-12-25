import { Subject, of, throwError } from "rxjs";
import { IFight } from "../../core/Models";
import { IPlanAccess } from "../../core/PlanAccess";
import { ShareDialogData } from "../../dialogs/shareDialog/share.model";
import { copyText, PlanAccess, PlanAccessHost } from "./planAccess";

const answer = (over: Partial<IPlanAccess> = {}): IPlanAccess =>
  ({ editorsOnly: true, owner: "Alice", role: "none", canEdit: false, saved: true, ...over });
const EDITOR = answer({ role: "editor", canEdit: true });

const viewOnlyFight = { id: "f1", name: "Plan", userName: "Alice", isDraft: false, editorsOnly: true, canEdit: false, role: "none" } as IFight;
const openFight = { id: "f1", name: "Plan", userName: "Alice", isDraft: false } as IFight;

/** Lets the answers of the server settle. */
const settle = () => new Promise<void>((resolve) => setTimeout(resolve));

function setUp(user: string | null = "Bob") {
  const refused = new Subject<void>();
  const controller = {
    data: { fight: undefined as IFight | undefined },
    fromPrivateReport: false,
    history: { viewOnly: false, refused },
  };
  const page = { user, fightId: "f1", link: "https://site/f1" };
  const authenticatedChanged = new Subject<void>();
  const host = {
    controller: () => controller as any,
    fightId: () => page.fightId,
    fightService: {
      getAccess: jest.fn(() => of(EDITOR)),
      acceptInvite: jest.fn(() => of(EDITOR)),
      setEditorsOnly: jest.fn(() => of(answer())),
      removeEditor: jest.fn(() => of(undefined)),
    } as any,
    notification: { info: jest.fn(), success: jest.fn(), warn: jest.fn(), error: jest.fn() },
    dialogService: { openLogin: jest.fn(), openShare: jest.fn(), confirm: jest.fn(() => Promise.resolve(true)) } as any,
    translate: { instant: (key: string, params?: { owner?: string }) => key + (params?.owner ? ":" + params.owner : "") } as any,
    username: () => page.user,
    authenticatedChanged,
    switched: jest.fn(),
    link: () => page.link,
    copyLink: jest.fn(),
  } satisfies PlanAccessHost;
  const access = new PlanAccess(host);
  access.start();
  /** The page loaded the fight. */
  const load = (fight: IFight) => {
    controller.data.fight = fight;
    access.fromFight(fight);
  };
  const said = () => [...host.notification.info.mock.calls, ...host.notification.warn.mock.calls].map((c) => c[0]);
  const signIn = (name: string) => {
    page.user = name;
    authenticatedChanged.next();
  };
  return { access, host, controller, page, refused, authenticatedChanged, load, said, signIn };
}

describe("PlanAccess", () => {
  beforeEach(() => jest.spyOn(console, "error").mockImplementation(() => undefined));
  afterEach(() => {
    jest.restoreAllMocks();
    localStorage.clear();
  });

  describe("from the plan that was loaded", () => {
    it("makes the page view-only, and says nothing: the page opens so", () => {
      const { access, host, controller, load, said } = setUp();
      load(viewOnlyFight);

      expect(access.viewOnly).toBe(true);
      expect(controller.history.viewOnly).toBe(true);
      expect(host.switched.mock.calls).toEqual([[true]]);
      expect(said()).toEqual([]);
    });

    it("leaves a plan that says nothing of it, a draft and a plan of the user's own as they were", () => {
      for (const fight of [openFight, { ...viewOnlyFight, isDraft: true }, { ...viewOnlyFight, id: "" }, { ...viewOnlyFight, canEdit: true, role: "owner" as const }]) {
        const { access, host, controller, load } = setUp();
        load(fight);
        expect(access.viewOnly).toBe(false);
        expect(controller.history.viewOnly).toBe(false);
        expect(host.switched).not.toHaveBeenCalled();
      }
    });
  });

  describe("on a published copy", () => {
    const copy = { ...viewOnlyFight, published: { id: "f1" } } as IFight;

    it("is view-only for its owner too, says that nobody can change it, and asks the server nothing", async () => {
      const { access, host, load, signIn } = setUp("Alice");
      load(copy);

      expect([access.viewOnly, access.published]).toEqual([true, true]);
      expect(access.hint).toBe("fightline.viewOnly.publishedHint");
      signIn("Carol");
      await settle();
      expect(host.fightService.getAccess).not.toHaveBeenCalled();
      expect(access.viewOnly).toBe(true);
    });

    it("becomes a plan like any other once a copy of it is saved", async () => {
      const { access, host, controller, load } = setUp("Bob");
      load(copy);
      const saved = { ...openFight, id: "f2", userName: "Bob" };
      controller.data.fight = saved;
      access.saved(saved);
      await settle();

      expect([access.viewOnly, access.published]).toEqual([false, false]);
      expect(host.fightService.getAccess).toHaveBeenCalled();
    });
  });

  describe("on a link without a plan", () => {
    it("is view-only, says why, and asks the server nothing when somebody signs in", async () => {
      const { access, host, controller, said, signIn } = setUp(null);
      access.notFound();

      expect([access.viewOnly, controller.history.viewOnly, access.hint]).toEqual([true, true, "fightline.notFound"]);
      signIn("Bob");
      await settle();
      expect(host.fightService.getAccess).not.toHaveBeenCalled();
      expect([access.viewOnly, said()]).toEqual([true, []]);
    });

    it("can be changed once it is saved as a plan", () => {
      const { access, host, controller } = setUp();
      access.notFound();
      controller.data.fight = openFight;
      access.saved(openFight);

      expect(access.viewOnly).toBe(false);
      expect(access.hint).not.toBe("fightline.notFound");
      expect(host.switched.mock.calls).toEqual([[true], [false]]);
    });
  });

  describe("asking the server again", () => {
    it("follows a change of the switch or the editors, and says it once", async () => {
      const { access, host, controller, load, said } = setUp();
      load(openFight);

      host.fightService.getAccess.mockReturnValue(of(answer()));
      await access.read();
      await access.read();
      expect(host.fightService.getAccess).toHaveBeenCalledWith("f1");
      expect(controller.history.viewOnly).toBe(true);
      expect(said()).toEqual(["fightline.viewOnly.on"]);

      host.fightService.getAccess.mockReturnValue(of(EDITOR));
      await access.read();
      expect(controller.history.viewOnly).toBe(false);
      expect(said()).toEqual(["fightline.viewOnly.on", "fightline.viewOnly.off"]);
      expect(host.switched.mock.calls).toEqual([[true], [false]]);
    });

    it("asks when somebody signs in or out", async () => {
      const { access, host, load, signIn } = setUp(null);
      load(viewOnlyFight);

      signIn("Bob");
      await settle();

      expect(host.fightService.getAccess).toHaveBeenCalledTimes(1);
      expect(access.viewOnly).toBe(false);
    });

    it("leaves things as they are without an answer", async () => {
      const { access, host, load, said } = setUp();
      load(viewOnlyFight);
      host.fightService.getAccess.mockReturnValue(throwError(() => ({ status: 0 })));

      await access.read();

      expect(access.viewOnly).toBe(true);
      expect(said()).toEqual([]);
    });

    it("takes the last answer asked for, not a late one", async () => {
      const { access, host, load } = setUp();
      load(openFight);
      const late = new Subject<IPlanAccess>();
      host.fightService.getAccess.mockReturnValueOnce(late).mockReturnValueOnce(of(EDITOR));

      const first = access.read();
      await access.read();
      late.next(answer());
      late.complete();
      await first;

      expect(access.viewOnly).toBe(false);
    });

    // building the plan runs commands, which a view-only plan refuses
    it("waits for the plan when it is still loading", async () => {
      const { access, host, controller, load } = setUp();
      host.fightService.getAccess.mockReturnValue(of(answer()));

      await access.read();
      expect(host.fightService.getAccess).not.toHaveBeenCalled();
      expect(controller.history.viewOnly).toBe(false);

      load(openFight);
      await settle();
      expect(controller.history.viewOnly).toBe(true);
    });

    it("stops with the page", async () => {
      const { access, host, load, signIn, refused, said } = setUp();
      load(openFight);
      access.stop();

      signIn("Carol");
      refused.next();
      await settle();

      expect(host.fightService.getAccess).not.toHaveBeenCalled();
      expect(said()).toEqual([]);
    });
  });

  it("says who can change the plan, and to sign in to someone who is not", () => {
    const signedIn = setUp();
    signedIn.load(viewOnlyFight);
    expect(signedIn.access.hint).toBe("fightline.viewOnly.hint:Alice");

    const visitor = setUp(null);
    visitor.load(viewOnlyFight);
    expect(visitor.access.hint).toBe("fightline.viewOnly.hint:Alice fightline.viewOnly.signIn");
  });

  it("knows a plan set to Only editors for everyone, its owner too, and not a draft", () => {
    const of = (fight: IFight) => {
      const { access, load } = setUp();
      load(fight);
      return access.editorsOnly;
    };
    expect(of(viewOnlyFight)).toBe(true);
    expect(of({ ...viewOnlyFight, canEdit: true, role: "owner" })).toBe(true);
    expect(of(openFight)).toBe(false);
    expect(of({ ...viewOnlyFight, isDraft: true })).toBe(false);
  });

  it("gives a viewer their own copy to change as soon as it is saved, also when the server does not answer", async () => {
    const { access, host, controller, page, load } = setUp();
    load(viewOnlyFight);
    host.fightService.getAccess.mockReturnValue(throwError(() => ({ status: 0 })));

    const copy = { ...openFight, id: "f2", userName: "Bob" };
    page.fightId = "f2";
    controller.data.fight = copy;
    access.saved(copy);
    await settle();

    expect(host.fightService.getAccess).toHaveBeenCalledWith("f2");
    expect(controller.history.viewOnly).toBe(false);
  });

  it("says that a plan is view-only at most once in 5 seconds", () => {
    const now = jest.spyOn(Date, "now").mockReturnValue(100000);
    const { load, refused, said } = setUp();
    load(viewOnlyFight);

    refused.next();
    refused.next();
    now.mockReturnValue(104999);
    refused.next();
    expect(said()).toEqual(["fightline.viewOnly.refused"]);

    now.mockReturnValue(105000);
    refused.next();
    expect(said()).toHaveLength(2);
  });

  describe("an invite link", () => {
    const open = (access: PlanAccess, address = "/f1?preset=a#invite=secret") => {
      const replace = jest.fn();
      access.takeInvite(address, replace);
      return replace;
    };

    it("is taken out of the address at once, and only an invite link is", () => {
      const { access, host } = setUp();
      expect(open(access)).toHaveBeenCalledWith("/f1?preset=a");
      expect(host.fightService.acceptInvite).not.toHaveBeenCalled();

      expect(open(setUp().access, "/f1")).not.toHaveBeenCalled();
      expect(open(setUp().access, "/f1#fight=3")).not.toHaveBeenCalled();
    });

    it("makes a signed-in user an editor once the plan is loaded, and says so once", async () => {
      const { access, host, controller, load, said } = setUp();
      open(access);
      load(viewOnlyFight);
      await settle();

      expect(host.fightService.acceptInvite).toHaveBeenCalledWith("f1", "secret");
      expect(controller.history.viewOnly).toBe(false);
      expect(said()).toEqual(["fightline.viewOnly.off"]);
    });

    it("says so too on a plan that could be changed already", async () => {
      const { access, load, said } = setUp();
      open(access);
      load(openFight);
      await settle();

      expect(said()).toEqual(["fightline.viewOnly.off"]);
    });

    it("asks to sign in first, and is accepted then, once", async () => {
      const { access, host, load, said, signIn } = setUp(null);
      open(access);
      load(viewOnlyFight);
      await settle();
      expect(host.fightService.acceptInvite).not.toHaveBeenCalled();
      expect(host.dialogService.openLogin).toHaveBeenCalledTimes(1);
      expect(said()).toEqual(["fightline.invite.signIn"]);

      signIn("Bob");
      await settle();
      expect(host.fightService.acceptInvite).toHaveBeenCalledWith("f1", "secret");
      expect(access.viewOnly).toBe(false);

      signIn("Bob");
      await settle();
      expect(host.fightService.acceptInvite).toHaveBeenCalledTimes(1);
    });

    it("that no longer works says to ask for a new one, and leaves the plan view-only", async () => {
      const { access, host, load, said } = setUp();
      host.fightService.acceptInvite.mockReturnValue(throwError(() => ({ status: 404, error: { problem: "inviteInvalid" } })));
      open(access);
      load(viewOnlyFight);
      await settle();

      expect(access.viewOnly).toBe(true);
      expect(said()).toEqual(["fightline.invite.invalid"]);
    });

    it("says why it was not accepted otherwise", async () => {
      for (const [error, key] of [
        [{ status: 409, error: { problem: "tooManyEditors" } }, "dialog.share.error.tooManyEditors"],
        [{ status: 500 }, "fightline.invite.failed"],
      ] as const) {
        const { access, host, load, said } = setUp();
        host.fightService.acceptInvite.mockReturnValue(throwError(() => error));
        open(access);
        load(viewOnlyFight);
        await settle();
        expect(said()).toEqual([key]);
      }
    });

    it("waits for the next sign-in when this one had ended", async () => {
      const { access, host, load, said, signIn } = setUp();
      host.fightService.acceptInvite.mockReturnValueOnce(throwError(() => ({ status: 401 })));
      open(access);
      load(viewOnlyFight);
      await settle();
      expect(said()).toEqual(["fightline.invite.signIn"]);
      expect(host.dialogService.openLogin).toHaveBeenCalledTimes(1);

      signIn("Bob");
      await settle();
      expect(host.fightService.acceptInvite).toHaveBeenLastCalledWith("f1", "secret");
      expect(access.viewOnly).toBe(false);
    });
  });

  describe("Menu → Share", () => {
    const dataOf = (host: ReturnType<typeof setUp>["host"]) => host.dialogService.openShare.mock.calls[0][0] as ShareDialogData;

    it("opens the dialog on the plan, and asks again after an editor left it", async () => {
      const { access, host, load } = setUp();
      load({ ...viewOnlyFight, canEdit: true, role: "editor" });
      host.dialogService.openShare.mockResolvedValue("left");
      host.fightService.getAccess.mockReturnValue(of(answer()));

      await access.share();

      const data = dataOf(host);
      expect([data.planName, data.link, data.user]).toEqual(["Plan", "https://site/f1", "Bob"]);
      expect(data.inviteLink("t")).toBe(location.origin + "/f1#invite=t");
      await data.api.setEditorsOnly(true);
      expect(host.fightService.setEditorsOnly).toHaveBeenCalledWith("f1", true);
      expect(access.viewOnly).toBe(true);
    });

    it("tells the open dialog each time the access was read again", async () => {
      const { access, host, load } = setUp();
      load(openFight);
      await access.share();
      const changed = jest.fn();
      dataOf(host).changed.subscribe(changed);

      await access.read();
      expect(changed).toHaveBeenCalledTimes(1);

      access.stop();
      await access.read();
      expect(changed).toHaveBeenCalledTimes(1);
    });

    it("knows of the owner's switch at once, without waiting to be told", async () => {
      const { access, host, load } = setUp("Alice");
      load({ ...openFight, canEdit: true, role: "owner" });
      host.fightService.setEditorsOnly.mockReturnValue(of(answer({ role: "owner", canEdit: true })));
      await access.share();

      await dataOf(host).api.setEditorsOnly(true);

      expect(access.editorsOnly).toBe(true);
      expect(access.viewOnly).toBe(false);
    });

    it("asks before a plan from a private report is shared, once per plan, and never for another", async () => {
      const { access, host, controller, load } = setUp();
      load(openFight);
      await access.share();
      const { mayShare } = dataOf(host);
      expect(await mayShare()).toBe(true);
      expect(host.dialogService.confirm).not.toHaveBeenCalled();

      controller.fromPrivateReport = true;
      host.dialogService.confirm.mockResolvedValueOnce(false);
      expect(await mayShare()).toBe(false);
      expect(await mayShare()).toBe(true);
      expect(await mayShare()).toBe(true);
      expect(host.dialogService.confirm).toHaveBeenCalledTimes(2);
    });

    it("does not ask again when the dialog was only closed", async () => {
      const { access, host, load } = setUp();
      load(openFight);
      host.dialogService.openShare.mockResolvedValue(undefined);

      await access.share();

      expect(host.fightService.getAccess).not.toHaveBeenCalled();
    });

    it("has no server to ask about a plan without its lasting link", async () => {
      const { access, host, page } = setUp();
      page.link = "";
      await access.share();
      expect(dataOf(host).api).toBeNull();
    });

    // the question is put in the page as HTML, and the plan's name is another person's
    it("puts the name of the plan in the question as text", async () => {
      const { access, host, load } = setUp();
      load({ ...openFight, name: "<img src=x>" });
      await access.share();
      await dataOf(host).confirmLeave();
      expect(host.dialogService.confirm.mock.calls[0][3].name).not.toContain("<");
    });
  });

  it("copies a text when the browser allows it", async () => {
    const writeText = jest.fn(() => Promise.resolve());
    expect(await copyText("link", { writeText })).toBe(true);
    expect(writeText).toHaveBeenCalledWith("link");
    expect(await copyText("link", { writeText: () => Promise.reject(new Error("no")) })).toBe(false);
    expect(await copyText("link", undefined)).toBe(false);
  });
});
