import { NO_ERRORS_SCHEMA } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { FormsModule } from "@angular/forms";
import { provideTranslateService, TranslatePipe, TranslateService } from "@ngx-translate/core";
import { NzSwitchComponent } from "ng-zorro-antd/switch";
import { Subject } from "rxjs";
import en from "../../assets/i18n/lang_en.json";
import { DownTimeComponent } from "./downtime.component";
import { SIDEPANEL_DATA, SidepanelParams } from "../sidepanel/ISidePanelComponent";

describe("DownTimeComponent", () => {
  let dispatch: jest.Mock;
  let refresh: Subject<void>;
  let phase: { id: string; comment: string; color: string; start: Date; end: Date };

  const create = () => {
    const data = { items: [phase], mode: "default", refresh } as unknown as SidepanelParams;
    return new DownTimeComponent({ dispatch } as never, data);
  };

  beforeEach(() => {
    dispatch = jest.fn();
    refresh = new Subject();
    const t0 = new Date(2000, 1, 1, 0, 0, 0).valueOf();
    phase = { id: "p", comment: "Adds", color: "rgba(0,128,0,.4)", start: new Date(t0 + 60_000), end: new Date(t0 + 95_000) };
  });

  it("says when and for how long", () => {
    const component = create();
    expect([component.from, component.to, component.length]).toEqual(["01:00", "01:35", "00:35"]);
  });

  it("switches the checkpoint of the phase, and follows the plan", () => {
    const component = create();
    expect([component.checkpoint, component.restartsAt]).toEqual([false, "01:35"]);

    component.setCheckpoint(true);
    expect(dispatch).toHaveBeenCalledWith("downtimeCheckpoint", { id: "p", checkpoint: true });

    Object.assign(phase, { checkpoint: true });
    refresh.next();
    expect(component.checkpoint).toBe(true);
  });

  it("tells its end in its own part, and its times after an earlier checkpoint by the clock that restarted", () => {
    const t0 = new Date(2000, 1, 1, 0, 0, 0).valueOf();
    const presenter = { view: {}, checkpoints: () => [t0 + 95_000] };
    Object.assign(phase, { presenter, checkpoint: true });
    expect([create().from, create().to, create().restartsAt]).toEqual(["01:00", "01:35", "01:35"]);

    Object.assign(phase, { start: new Date(t0 + 100_000), end: new Date(t0 + 160_000), checkpoint: false });
    expect([create().from, create().to]).toEqual(["00:05", "01:05"]);
  });

  it("keeps a comment being typed when the plan changes", () => {
    const component = create();
    component.onComment("Intermission");
    refresh.next();
    expect(component.comment).toBe("Intermission");
    expect(component.modified).toBe(true);
  });

  it("saves the comment trimmed, and puts it back on Cancel", () => {
    const component = create();
    component.onComment("  Intermission ");
    component.saveComment();
    expect(dispatch).toHaveBeenCalledWith("downtimeComment", { id: "p", comment: "Intermission" });

    component.onComment("x");
    component.revertComment();
    expect(component.comment).toBe("Adds");
  });

  it("knows a preset colour written another way", () => {
    const component = create();
    expect(component.isColor("rgba(0, 128, 0, 0.4)")).toBe(true);
    expect(component.isPreset).toBe(true);
  });

  it("shows a colour while it is picked and gives it to the phase once, when the picker closes", () => {
    const component = create();
    component.onPickerOpen(true);
    component.pickColor("rgba(10, 20, 30, 0.5)");
    component.pickColor("rgba(12, 22, 32, 0.5)");

    expect(dispatch).not.toHaveBeenCalled();
    expect(component.shown).toBe("rgba(12, 22, 32, 0.5)");
    expect(component.isPreset).toBe(false);

    component.onPickerOpen(false);

    expect(dispatch).toHaveBeenCalledTimes(1);
    expect(dispatch).toHaveBeenCalledWith("downTimeColor", { id: "p", color: "rgba(12, 22, 32, 0.5)" });
    expect(component.customOpen).toBe(false);
  });

  it("changes nothing when the picker closes on the colour the phase has", () => {
    const component = create();
    component.onPickerOpen(true);
    component.pickColor("rgba(0, 128, 0, 0.4)");
    component.onPickerOpen(false);

    component.onPickerOpen(true);
    component.onPickerOpen(false);

    expect(dispatch).not.toHaveBeenCalled();
    expect(component.shown).toBe("rgba(0,128,0,.4)");
  });
});

describe("the switch in the panel of a phase", () => {
  const draw = (mode: string) => {
    TestBed.resetTestingModule();
    TestBed.overrideComponent(DownTimeComponent, { set: { imports: [TranslatePipe, FormsModule, NzSwitchComponent], schemas: [NO_ERRORS_SCHEMA] } });
    const t0 = new Date(2000, 1, 1, 0, 0, 0).valueOf();
    const phase = { id: "p", comment: "Adds", color: "", start: new Date(t0 + 60_000), end: new Date(t0 + 95_000), checkpoint: true };
    TestBed.configureTestingModule({
      imports: [DownTimeComponent],
      providers: [
        provideTranslateService(),
        { provide: "DispatcherPayloads", useValue: { dispatch: jest.fn() } },
        { provide: SIDEPANEL_DATA, useValue: { items: [phase], mode, refresh: new Subject<void>() } },
      ],
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation("en", en);
    translate.use("en");
    const fixture = TestBed.createComponent(DownTimeComponent);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  };

  it("says when the fight restarts and what that resets", () => {
    const panel = draw("default");
    expect(panel.querySelector("label[for=sp-phase-checkpoint]").textContent).toBe("Checkpoint when this phase ends");
    expect(panel.querySelector("#sp-phase-checkpoint-hint").textContent).toBe(
      "The fight restarts at 01:35: recasts are reset, statuses end and everyone is at full HP. Medicine keeps its recast."
    );
  });

  it("is not offered on a view-only plan, which still says there is a checkpoint", () => {
    const panel = draw("view");
    expect(panel.querySelector("nz-switch")).toBeNull();
    expect(panel.querySelector(".sp-sub").textContent).toContain("Checkpoint");
  });
});
