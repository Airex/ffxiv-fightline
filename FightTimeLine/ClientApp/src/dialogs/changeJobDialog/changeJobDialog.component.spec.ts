import { TestBed } from "@angular/core/testing";
import { provideNoopAnimations } from "@angular/platform-browser/animations";
import { provideTranslateService } from "@ngx-translate/core";
import { NzIconService } from "ng-zorro-antd/icon";
import { NZ_MODAL_DATA, NzModalRef } from "ng-zorro-antd/modal";
import { of } from "rxjs";
import { SupportedLanguages } from "../../core/Models";
import { FFXIVJobRegistryService } from "../../services/jobregistry-ffxiv.service";
import { job, jobs, play } from "../../tests/testFunctions";
import { ChangeJobDialogData, changeJobData } from "./changeJob.model";
import { ChangeJobDialogComponent, NO_COUNTERPART } from "./changeJobDialog.component";

describe("ChangeJobDialogComponent", () => {
  const dialogRef = { close: jest.fn(), destroy: jest.fn() };
  let data: ChangeJobDialogData;

  beforeEach(() => {
    jest.clearAllMocks();
    const { holders, controller } = play(
      job("PLD"), jobs.WAR("0:10", "Rampart"), jobs.WAR("0:20", "Holmgang"), jobs.WAR("4:50", "Holmgang"), jobs.WAR("0:05", "Inner Release")
    );
    data = changeJobData(
      { controller, holders, registry: new FFXIVJobRegistryService(), level: 100, language: SupportedLanguages.en, parties: { version: 1, parties: [] } },
      "WAR"
    );
  });
  afterEach(() => localStorage.clear());

  const create = () => new ChangeJobDialogComponent(dialogRef as unknown as NzModalRef, data);

  it("does nothing until a job is picked", () => {
    const dialog = create();
    expect([dialog.job, dialog.preview]).toEqual([null, null]);
    dialog.change();
    expect(dialogRef.close).not.toHaveBeenCalled();
  });

  it("closes with the job and the counterparts chosen", () => {
    const dialog = create();
    dialog.pick("PLD");
    expect(dialog.preview).toMatchObject({ carried: 2, leftOut: 2 });

    dialog.choose("Inner Release", "Fight or Flight");
    dialog.choose("Holmgang", NO_COUNTERPART);
    expect(dialog.preview).toMatchObject({ carried: 2, leftOut: 2 });
    expect(dialog.preview.rows.map((r) => [r.ability.name, r.choice, r.doesNotFit]).sort()).toEqual([
      ["Holmgang", null, 0], ["Inner Release", "Fight or Flight", 0],
    ]);

    dialog.change();
    expect(dialogRef.close).toHaveBeenCalledWith({
      job: "PLD",
      counterparts: expect.objectContaining({ "Inner Release": "Fight or Flight", Holmgang: null, Rampart: "Rampart" }),
    });
  });

  it("starts again from the rules for another job, and keeps the choices when the same is picked", () => {
    const dialog = create();
    dialog.pick("PLD");
    dialog.choose("Holmgang", NO_COUNTERPART);
    dialog.pick("PLD");
    expect(dialog.preview.rows.find((r) => r.ability.name === "Holmgang").choice).toBeNull();
    dialog.pick("GNB");
    expect(dialog.preview.rows.find((r) => r.ability.name === "Holmgang").choice).toBe("Superbolide");
  });

  it("is dismissed by Cancel", () => {
    create().cancel();
    expect(dialogRef.destroy).toHaveBeenCalled();
    expect(dialogRef.close).not.toHaveBeenCalled();
  });

  it("draws the jobs, then a line for each ability, the same ones as one, and what is carried", () => {
    TestBed.configureTestingModule({
      imports: [ChangeJobDialogComponent],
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
        { provide: NZ_MODAL_DATA, useValue: data },
      ],
    });
    const fixture = TestBed.createComponent(ChangeJobDialogComponent);
    fixture.detectChanges();
    const page = fixture.nativeElement as HTMLElement;
    const offered = [...page.querySelectorAll<HTMLButtonElement>("[role=radio]")];
    expect(offered.map((b) => b.querySelector(".job-name").textContent)).toEqual(["Paladin", "Dark Knight", "Gunbreaker", "Any tank"]);
    expect(offered.map((b) => !!b.querySelector(".tag"))).toEqual([true, false, false, false]);
    expect(page.querySelector(".list")).toBeNull();

    offered[0].click();
    fixture.detectChanges();

    expect(offered[0].getAttribute("aria-checked")).toBe("true");
    const rows = [...page.querySelectorAll(".row")];
    expect(rows).toHaveLength(3);
    expect(rows.map((r) => r.querySelector(".name")?.textContent)).toEqual(expect.arrayContaining(["Holmgang", "Inner Release"]));
    expect(rows[2].textContent).toContain("dialog.changeJob.same");
    expect(page.querySelectorAll(".warn")).toHaveLength(1);
    expect(page.textContent).toContain("dialog.changeJob.summary");
    expect(page.textContent).toContain("dialog.changeJob.statsDefaults");
  });
});
