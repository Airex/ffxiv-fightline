import { HttpClient } from "@angular/common/http";
import { firstValueFrom, of } from "rxjs";
import { IGameService } from "../game.service-interface";
import { FightsService } from "./fight.service";
import { FightsMockService } from "./fight.service-mock";

describe("FightsService and who can change a plan", () => {
  let http: { get: jest.Mock; post: jest.Mock };
  let service: FightsService;
  // the header has the token of this site sent
  const options = { headers: { fightService: "true" } };

  beforeEach(() => {
    http = { get: jest.fn(() => of(null)), post: jest.fn(() => of(null)) };
    service = new FightsService({ name: "ffxiv" } as IGameService, http as unknown as HttpClient, "https://site/");
  });

  it("reads the access, the editors and the invite links", () => {
    service.getAccess("f1");
    service.getEditors("f1");
    service.getInvites("f1");

    expect(http.get.mock.calls).toEqual([
      ["https://site/api/data/access/f1", options],
      ["https://site/api/data/access/f1/editors", options],
      ["https://site/api/data/access/f1/invites", options],
    ]);
  });

  it("sends each change as the server takes it", () => {
    service.setEditorsOnly("f1", true);
    service.addEditor("f1", "Bob");
    service.removeEditor("f1", "Bob");
    service.createInvite("f1");
    service.removeInvite("f1", "i1");
    service.acceptInvite("f1", "token");

    expect(http.post.mock.calls).toEqual([
      ["https://site/api/data/access/f1", { editorsOnly: true }, options],
      ["https://site/api/data/access/f1/editors", { userName: "Bob" }, options],
      ["https://site/api/data/access/f1/editors/remove", { userName: "Bob" }, options],
      ["https://site/api/data/access/f1/invites", null, options],
      ["https://site/api/data/access/f1/invites/i1/remove", null, options],
      ["https://site/api/data/access/f1/invites/accept", { token: "token" }, options],
    ]);
  });
});

describe("FightsMockService and who can change a plan", () => {
  let service: FightsMockService;
  const refusal = (call: Promise<unknown>) => call.then(() => null, (e) => [e.status, e.error?.problem]);

  beforeEach(() => (service = new FightsMockService()));

  it("has the mock user's own saved plan, open to anyone until it is switched", async () => {
    expect(await firstValueFrom(service.getAccess("f1"))).toEqual({
      editorsOnly: false, owner: "Dummy", role: "owner", canEdit: true, saved: true,
    });
    expect((await firstValueFrom(service.setEditorsOnly("f1", true))).editorsOnly).toBe(true);
    expect((await firstValueFrom(service.getAccess("F1"))).editorsOnly).toBe(true);
    expect((await firstValueFrom(service.getAccess("f2"))).editorsOnly).toBe(false);
  });

  it("adds any name but none and the owner's, each once, and removes it", async () => {
    await firstValueFrom(service.addEditor("f1", " Bob "));
    await firstValueFrom(service.addEditor("f1", "bob"));
    expect((await firstValueFrom(service.getEditors("f1"))).map((e) => e.userName)).toEqual(["Bob"]);
    expect(await refusal(firstValueFrom(service.addEditor("f1", " ")))).toEqual([400, "nameRequired"]);
    expect(await refusal(firstValueFrom(service.addEditor("f1", "dummy")))).toEqual([409, "isOwner"]);

    await firstValueFrom(service.removeEditor("f1", "BOB"));
    expect(await firstValueFrom(service.getEditors("f1"))).toEqual([]);
  });

  it("gives an invite link's token once, takes it, and forgets a revoked one", async () => {
    const made = await firstValueFrom(service.createInvite("f1"));
    const [listed] = await firstValueFrom(service.getInvites("f1"));
    expect(listed).toEqual({ id: made.id, createDate: made.createDate, expireDate: made.expireDate });
    expect((await firstValueFrom(service.acceptInvite("f1", made.token))).canEdit).toBe(true);

    await firstValueFrom(service.removeInvite("f1", made.id));
    expect(await refusal(firstValueFrom(service.acceptInvite("f1", made.token)))).toEqual([404, "inviteInvalid"]);
  });

  it("makes at most 5 invite links at a time", async () => {
    for (let i = 0; i < 5; i++) {
      await firstValueFrom(service.createInvite("f1"));
    }
    expect(await refusal(firstValueFrom(service.createInvite("f1")))).toEqual([409, "tooManyInvites"]);
  });
});
