import { Subject } from "rxjs";
import { FightLoadDialogComponent } from "../dialogs/fightLoadDialog/fightLoadDialog.component";
import { DialogService } from "./DialogService";

jest.mock("../helpers/pageStyles", () => ({ loadPageStyles: () => Promise.resolve() }));

describe("DialogService.openLoad", () => {
  let closed: Subject<void>;
  let modals: { openModals: unknown[]; create: jest.Mock };
  let service: DialogService;

  const settle = () => new Promise((resolve) => setTimeout(resolve));

  beforeEach(() => {
    closed = new Subject();
    modals = { openModals: [], create: jest.fn(() => ({ afterClose: closed })) };
    service = new DialogService(modals as never, {} as never, {} as never, {} as never);
  });

  it("opens the dialog on the tab asked for, on Saved to account when none is", async () => {
    service.openLoad("device");
    await settle();
    service.openLoad();
    await settle();

    expect(modals.create.mock.calls.map(([options]) => [options.nzContent, options.nzData])).toEqual([
      [FightLoadDialogComponent, { tab: "device" }],
      [FightLoadDialogComponent, { tab: "account" }],
    ]);
  });

  it("resolves once the dialog has closed", async () => {
    let done = false;
    const opened = service.openLoad("device").then(() => (done = true));
    await settle();
    expect(modals.create).toHaveBeenCalled();
    expect(done).toBe(false);

    closed.next();
    await opened;

    expect(done).toBe(true);
  });
});
