import { ChangeDetectorRef } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { provideNoopAnimations } from "@angular/platform-browser/animations";
import { provideTranslateService } from "@ngx-translate/core";
import { NzIconService } from "ng-zorro-antd/icon";
import { NZ_MODAL_DATA, NzModalRef } from "ng-zorro-antd/modal";
import { of, Subject } from "rxjs";
import { INewPlanInvite, IPlanAccess } from "../../core/PlanAccess";
import { ShareApi, ShareDialogData } from "./share.model";
import { ShareDialogComponent } from "./shareDialog.component";

describe("ShareDialogComponent", () => {
  const HOUR = 60 * 60 * 1000;
  let access: IPlanAccess;
  let api: { [K in keyof ShareApi]: jest.Mock };
  let dialogRef: { close: jest.Mock; destroy: jest.Mock };
  let cdr: { markForCheck: jest.Mock };
  let copyText: jest.Mock;
  let confirmLeave: jest.Mock;
  let copyLink: jest.Mock;
  let mayShare: jest.Mock;
  let changed: Subject<void>;

  const invite = (id: string, hours: number): INewPlanInvite => ({
    id,
    token: "token-" + id,
    createDate: new Date(Date.now() - HOUR).toISOString(),
    expireDate: new Date(Date.now() + hours * HOUR).toISOString(),
  });
  /** Lets the promises of the server settle. */
  const settle = () => new Promise((r) => setTimeout(r));

  const open = async (data: Partial<ShareDialogData> = {}) => {
    const dialog = new ShareDialogComponent(
      dialogRef as unknown as NzModalRef,
      {
        planName: "My plan",
        link: "https://site/f1",
        user: "Alice",
        api: api as unknown as ShareApi,
        changed,
        copyLink,
        mayShare,
        copyText,
        inviteLink: (token) => "https://site/f1#invite=" + token,
        confirmLeave,
        ...data,
      },
      cdr as unknown as ChangeDetectorRef
    );
    await settle();
    return dialog;
  };

  beforeEach(() => {
    access = { editorsOnly: true, owner: "Alice", role: "owner", canEdit: true, saved: true };
    api = {
      access: jest.fn(() => Promise.resolve(access)),
      setEditorsOnly: jest.fn((editorsOnly: boolean) => Promise.resolve({ ...access, editorsOnly })),
      editors: jest.fn(() => Promise.resolve([{ userName: "Carol", addedDate: "2026-12-25T10:00:00Z" }])),
      addEditor: jest.fn((userName: string) => Promise.resolve({ userName, addedDate: "2026-12-25T11:00:00Z" })),
      removeEditor: jest.fn(() => Promise.resolve()),
      invites: jest.fn(() => {
        const { token, ...listed } = invite("i1", 23);
        return Promise.resolve([listed]);
      }),
      createInvite: jest.fn(() => Promise.resolve(invite("i2", 24))),
      removeInvite: jest.fn(() => Promise.resolve()),
    };
    dialogRef = { close: jest.fn(), destroy: jest.fn() };
    cdr = { markForCheck: jest.fn() };
    copyText = jest.fn(() => Promise.resolve(true));
    confirmLeave = jest.fn(() => Promise.resolve(true));
    copyLink = jest.fn();
    mayShare = jest.fn(() => Promise.resolve(true));
    changed = new Subject();
    jest.spyOn(console, "error").mockImplementation(() => undefined);
  });

  afterEach(() => jest.restoreAllMocks());

  it("asks the server when it opens, and draws what it answered", async () => {
    const dialog = await open();

    expect(dialog.loading).toBe(false);
    expect(dialog.editorsOnly).toBe(true);
    expect(dialog.editors.map((e) => e.userName)).toEqual(["Carol"]);
    expect(dialog.invites.map((i) => i.id)).toEqual(["i1"]);
    expect(dialog.link).toBe("https://site/f1");
    expect(cdr.markForCheck).toHaveBeenCalled();
  });

  it("says when the server did not answer, and asks again", async () => {
    api.access.mockRejectedValueOnce(new Error("offline"));
    const dialog = await open();
    expect(dialog.loadFailed).toBe(true);

    await dialog.load();
    expect(dialog.loadFailed).toBe(false);
    expect(dialog.sections.choice).toBe("switch");
  });

  it("switches who can change the plan, and shows what the server answered", async () => {
    const dialog = await open();

    await dialog.switchTo(false);

    expect(api.setEditorsOnly).toHaveBeenCalledWith(false);
    expect(dialog.editorsOnly).toBe(false);
    expect(dialog.access.editorsOnly).toBe(false);
  });

  it("leaves the choice as it was when the server refuses it, and says so", async () => {
    api.setEditorsOnly.mockRejectedValueOnce({ status: 500 });
    const dialog = await open();

    await dialog.switchTo(false);

    expect(dialog.editorsOnly).toBe(true);
    expect(dialog.failure).toEqual({ part: "choice", key: "dialog.share.error.failed" });
  });

  it("adds an editor by the name typed, without its spaces, and lists them by name", async () => {
    const dialog = await open();
    dialog.name = " Bob ";

    await dialog.addEditor();

    expect(api.addEditor).toHaveBeenCalledWith("Bob");
    expect(dialog.editors.map((e) => e.userName)).toEqual(["Bob", "Carol"]);
    expect(dialog.name).toBe("");
  });

  it("lists an editor added again once", async () => {
    const dialog = await open();
    dialog.name = "carol";
    api.addEditor.mockResolvedValueOnce({ userName: "Carol", addedDate: "2026-12-25T10:00:00Z" });

    await dialog.addEditor();

    expect(dialog.editors.map((e) => e.userName)).toEqual(["Carol"]);
  });

  it("sends nothing for an empty name, and says why another was refused", async () => {
    const dialog = await open();
    dialog.name = "  ";
    await dialog.addEditor();
    expect(api.addEditor).not.toHaveBeenCalled();

    api.addEditor.mockRejectedValueOnce({ status: 404, error: { problem: "userNotFound" } });
    dialog.name = "Nobody";
    await dialog.addEditor();
    expect(dialog.failure).toEqual({ part: "editors", key: "dialog.share.error.userNotFound" });
    expect(dialog.name).toBe("Nobody");
  });

  it("removes an editor", async () => {
    const dialog = await open();

    await dialog.removeEditor(dialog.editors[0]);

    expect(api.removeEditor).toHaveBeenCalledWith("Carol");
    expect(dialog.editors).toEqual([]);
  });

  it("makes an invite link and copies it", async () => {
    const dialog = await open();

    await dialog.newInvite();

    expect(copyText).toHaveBeenCalledWith("https://site/f1#invite=token-i2");
    expect(dialog.inviteCopied).toBe(true);
    expect(dialog.inviteToCopy).toBe("");
    expect(dialog.invites.map((i) => i.id).sort()).toEqual(["i1", "i2"]);
    // the list has nothing to copy a link from again
    expect(JSON.stringify(dialog.invites)).not.toContain("token");
  });

  // its token is told only once: without this the link would be lost
  it("shows the invite link to copy by hand when the browser does not allow copying", async () => {
    copyText.mockResolvedValueOnce(false);
    const dialog = await open();

    await dialog.newInvite();

    expect(dialog.inviteCopied).toBe(false);
    expect(dialog.inviteToCopy).toBe("https://site/f1#invite=token-i2");
  });

  it("revokes an invite link, and says when there are too many", async () => {
    const dialog = await open();
    await dialog.revoke(dialog.invites[0]);
    expect(api.removeInvite).toHaveBeenCalledWith("i1");
    expect(dialog.invites).toEqual([]);

    api.createInvite.mockRejectedValueOnce({ status: 409, error: { problem: "tooManyInvites" } });
    await dialog.newInvite();
    expect(dialog.failure).toEqual({ part: "invites", key: "dialog.share.error.tooManyInvites" });
  });

  it("asks for no editors and no invite links for someone who has no say", async () => {
    access = { ...access, role: "none", canEdit: false };
    const dialog = await open({ user: "Dave" });

    expect(dialog.sections.lineKey).toBe("dialog.share.viewer");
    expect(api.editors).not.toHaveBeenCalled();
    expect(api.invites).not.toHaveBeenCalled();
    await dialog.switchTo(false);
    expect(api.setEditorsOnly).not.toHaveBeenCalled();
  });

  it("asks the server nothing about a draft, and has no link for it", async () => {
    const dialog = await open({ api: null, link: "" });

    expect(dialog.link).toBe("");
    expect(dialog.loading).toBe(false);
    expect(dialog.sections.lineKey).toBe("dialog.share.notSaved");
  });

  it("has no link for a draft opened by its own address: the first save gives it another one", async () => {
    access = { ...access, saved: false };
    const dialog = await open();

    expect(dialog.link).toBe("");
  });

  it("lets an editor leave once they said so, and closes with it", async () => {
    access = { ...access, role: "editor" };
    const dialog = await open({ user: "Carol" });
    expect(api.invites).not.toHaveBeenCalled();

    confirmLeave.mockResolvedValueOnce(false);
    await dialog.leave();
    expect(api.removeEditor).not.toHaveBeenCalled();

    await dialog.leave();
    expect(api.removeEditor).toHaveBeenCalledWith("Carol");
    expect(dialogRef.close).toHaveBeenCalledWith("left");
  });

  describe("when who can change the plan is changed elsewhere", () => {
    const editor = (userName: string) => ({ userName, addedDate: "2026-12-25T10:00:00Z" });
    const joined = () => api.editors.mockResolvedValue([editor("Carol"), editor("Dave")]);
    const names = (dialog: ShareDialogComponent) => dialog.editors.map((e) => e.userName);

    it("lists a player who became an editor, and shows nothing of the reading", async () => {
      const dialog = await open();
      joined();
      cdr.markForCheck.mockClear();

      changed.next();
      expect(dialog.loading).toBe(false);
      expect(cdr.markForCheck).not.toHaveBeenCalled();
      await settle();

      expect(names(dialog)).toEqual(["Carol", "Dave"]);
      expect(cdr.markForCheck).toHaveBeenCalled();
    });

    it("keeps what is typed, a refusal and an invite link to copy", async () => {
      const dialog = await open();
      copyText.mockResolvedValueOnce(false);
      await dialog.newInvite();
      api.addEditor.mockRejectedValueOnce({ status: 404, error: { problem: "userNotFound" } });
      dialog.name = "Nobody";
      await dialog.addEditor();
      joined();

      changed.next();
      await settle();

      expect(names(dialog)).toEqual(["Carol", "Dave"]);
      expect(dialog.name).toBe("Nobody");
      expect(dialog.failure).toEqual({ part: "editors", key: "dialog.share.error.userNotFound" });
      expect(dialog.inviteToCopy).toBe("https://site/f1#invite=token-i2");
    });

    it("leaves the lists as they were without an answer", async () => {
      const dialog = await open();
      api.access.mockRejectedValueOnce(new Error("offline"));

      changed.next();
      await settle();

      expect(names(dialog)).toEqual(["Carol"]);
      expect(dialog.loadFailed).toBe(false);
    });

    it("reads nothing while a change of its own is under way, and once it is done", async () => {
      const dialog = await open();
      const removing = new Subject<void>();
      api.removeEditor.mockReturnValueOnce(new Promise<void>((resolve) => removing.subscribe(resolve)));
      const done = dialog.removeEditor(dialog.editors[0]);
      api.editors.mockResolvedValue([editor("Dave")]);

      changed.next();
      changed.next();
      await settle();
      expect(api.access).toHaveBeenCalledTimes(1);

      removing.next();
      await done;
      await settle();
      expect(api.access).toHaveBeenCalledTimes(2);
      expect(names(dialog)).toEqual(["Dave"]);
    });

    it("reads again when a change made here came in between: the answer is from before it", async () => {
      const dialog = await open();
      const answers: ((list: unknown[]) => void)[] = [];
      api.editors.mockImplementationOnce(() => new Promise((resolve) => answers.push(resolve)));
      changed.next();
      await settle();

      dialog.name = "Bob";
      await dialog.addEditor();
      api.editors.mockResolvedValue([editor("Carol"), editor("Bob")]);
      answers[0]([editor("Carol")]);
      // the late answer is not shown, not even for a moment
      await Promise.resolve();
      expect(names(dialog)).toEqual(["Bob", "Carol"]);
      await settle();

      expect(api.access).toHaveBeenCalledTimes(3);
      expect(names(dialog)).toEqual(["Bob", "Carol"]);
    });

    it("stops with the dialog", async () => {
      const dialog = await open();
      dialog.ngOnDestroy();
      expect(changed.observed).toBe(false);
    });
  });

  // Copy link asks before data of a report not public on FFLogs is shared: these share the plan too
  describe("a plan from a private report", () => {
    it("is shared with nobody when the user declines", async () => {
      copyText.mockResolvedValueOnce(false);
      const dialog = await open();
      await dialog.newInvite();
      api.createInvite.mockClear();
      mayShare.mockResolvedValue(false);

      dialog.name = "Bob";
      await dialog.addEditor();
      await dialog.newInvite();

      expect(mayShare).toHaveBeenCalledTimes(3);
      expect(api.addEditor).not.toHaveBeenCalled();
      expect(api.createInvite).not.toHaveBeenCalled();
      expect(dialog.name).toBe("Bob");
      expect(dialog.busy).toBeNull();
      // the link made before is still there to copy
      expect(dialog.inviteToCopy).toBe("https://site/f1#invite=token-i2");
    });

    it("is shared once the user agrees", async () => {
      const dialog = await open();
      dialog.name = "Bob";
      await dialog.addEditor();
      await dialog.newInvite();

      expect(mayShare).toHaveBeenCalledTimes(2);
      expect(api.addEditor).toHaveBeenCalledWith("Bob");
      expect(api.createInvite).toHaveBeenCalledTimes(1);
    });
  });

  describe("as it is drawn", () => {
    const draw = async (user: string | null) => {
      TestBed.configureTestingModule({
        imports: [ShareDialogComponent],
        providers: [
          provideTranslateService(),
          provideNoopAnimations(),
          {
            provide: NzIconService,
            useValue: {
              getRenderedContent: () => of(document.createElementNS("http://www.w3.org/2000/svg", "svg")),
              changeAssetsSource: () => undefined,
            },
          },
          { provide: NzModalRef, useValue: { ...dialogRef, getConfig: () => ({}), updateConfig: () => undefined } },
          {
            provide: NZ_MODAL_DATA,
            useValue: { planName: "My plan", link: "https://site/f1", user, api, changed, copyLink, mayShare, copyText, inviteLink: () => "", confirmLeave },
          },
        ],
      });
      const fixture = TestBed.createComponent(ShareDialogComponent);
      await settle();
      fixture.detectChanges();
      await settle();
      fixture.detectChanges();
      return fixture.nativeElement as HTMLElement;
    };
    const radios = (el: HTMLElement) => [...el.querySelectorAll<HTMLInputElement>("input[type=radio]")].map((r) => [r.checked, r.disabled]);

    it("gives the owner the choice, the editors, a name to add and the invite links", async () => {
      const el = await draw("Alice");

      expect(el.querySelector<HTMLInputElement>("#share-link").value).toBe("https://site/f1");
      expect(radios(el)).toEqual([[false, false], [true, false]]);
      expect([...el.querySelectorAll(".name")].map((n) => n.textContent.trim()).slice(0, 2)).toEqual(["Alice", "Carol"]);
      expect(el.querySelector("#share-name")).not.toBeNull();
      expect(el.textContent).toContain("dialog.share.revoke");
      expect(el.textContent).not.toContain("dialog.share.editorsLater");
    });

    it("gives an editor the choice to see only, and nobody to remove", async () => {
      access = { ...access, role: "editor" };
      const el = await draw("Carol");

      expect(radios(el)).toEqual([[false, true], [true, true]]);
      expect(el.querySelector("#share-name")).toBeNull();
      expect(el.querySelectorAll(".row button")).toHaveLength(0);
      expect(el.textContent).not.toContain("dialog.share.invites");
    });

    it("gives anyone else the link and one line", async () => {
      access = { ...access, role: "none", canEdit: false };
      const el = await draw(null);

      expect(el.querySelector<HTMLInputElement>("#share-link").value).toBe("https://site/f1");
      expect(el.querySelector(".who-line").textContent).toBe("dialog.share.viewer");
      expect(radios(el)).toEqual([]);
    });
  });
});
