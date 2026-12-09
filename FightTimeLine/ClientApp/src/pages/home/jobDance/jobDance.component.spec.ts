import { ElementRef, NgZone, QueryList } from "@angular/core";
import { IJob, Role } from "../../../core/Models";
import { JobDanceComponent } from "./jobDance.component";
import { FORMATIONS } from "./jobDance.model";

function job(name: string, role: Role, icon = `/assets/${name}.png`): IJob {
  return { name, fullName: name + " full", fullNameTranslation: { en: name + " full", de: name + " voll" }, role, icon } as unknown as IJob;
}

const JOBS: IJob[] = [
  job("PLD", Role.Tank), job("WAR", Role.Tank), job("DRK", Role.Tank),
  job("WHM", Role.Healer), job("SCH", Role.Healer), job("AST", Role.Healer),
  job("MNK", Role.Melee), job("DRG", Role.Melee), job("NIN", Role.Melee),
  job("BRD", Role.Range), job("BLM", Role.Caster),
  job("NOICON", Role.Caster, ""),
];

const zone = { runOutsideAngular: (fn: () => unknown) => fn() } as unknown as NgZone;

const BEAT = 520;
const FORMATION_MS = BEAT * 8;

function build(lang = "en"): JobDanceComponent {
  const gameService = { jobRegistry: { getJobs: () => JOBS } } as never;
  const translate = { getCurrentLang: () => lang } as never;
  const cdr = { detectChanges: jest.fn() } as never;
  return new JobDanceComponent(gameService, translate, zone, cdr);
}

const roleOf = (icon: string) => JOBS.find(j => j.icon === icon).role;

/** Gives the component a stage and one element per dancer, as the template would. */
function attach(component: JobDanceComponent): HTMLElement[] {
  component.stage = new ElementRef(document.createElement("div"));
  const elements = component.dancers.map(() => document.createElement("div"));
  const list = new QueryList<ElementRef<HTMLElement>>();
  list.reset(elements.map(e => new ElementRef(e)));
  component.dancerElements = list;
  return elements;
}

describe("JobDanceComponent", () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it("picks a party of eight distinct jobs that have icons", () => {
    const component = build();
    expect(component.dancers).toHaveLength(8);
    expect(new Set(component.dancers.map(d => d.icon)).size).toBe(8);
    expect(component.dancers.every(d => !!d.icon)).toBe(true);
  });

  it("names the dancers in the language of the site", () => {
    const component = build("de");
    expect(component.dancers.every(d => d.name.endsWith(" voll"))).toBe(true);
  });

  it("gathers the party in the first formation, then moves on the timer", () => {
    const component = build();
    const elements = attach(component);
    component.ngAfterViewInit();
    expect(component.stage.nativeElement.dataset.formation).toBe(FORMATIONS[0].name);
    expect(elements[0].style.getPropertyValue("--x")).toBe(FORMATIONS[0].points[0].x + "%");

    jest.advanceTimersByTime(1000);
    expect(component.stage.nativeElement.dataset.formation).not.toBe(FORMATIONS[0].name);
    component.ngOnDestroy();
  });

  it("stops its timers when destroyed", () => {
    const component = build();
    attach(component);
    component.ngAfterViewInit();
    component.ngOnDestroy();
    const before = component.stage.nativeElement.dataset.formation;
    jest.advanceTimersByTime(60_000);
    expect(component.stage.nativeElement.dataset.formation).toBe(before);
  });

  it("swaps a dancer for another job of the same role every third formation", () => {
    const component = build();
    const elements = attach(component);
    const before = component.dancers.map(d => d.icon);
    component.ngAfterViewInit();

    // entry, then two more formations: no swap yet
    jest.advanceTimersByTime(450 + FORMATION_MS * 2 + BEAT * 3 - 100);
    expect(component.dancers.map(d => d.icon)).toEqual(before);

    // the third formation swaps three beats in; the leaving dancer is marked first
    jest.advanceTimersByTime(200);
    expect(elements.some(e => e.classList.contains("swap-out"))).toBe(true);
    jest.advanceTimersByTime(1000);

    const after = component.dancers.map(d => d.icon);
    const changed = after.map((icon, i) => i).filter(i => after[i] !== before[i]);
    expect(changed.length).toBeGreaterThanOrEqual(1);
    expect(changed.length).toBeLessThanOrEqual(2);
    for (const i of changed) {
      expect(roleOf(after[i])).toBe(roleOf(before[i]));
    }
    expect(new Set(after).size).toBe(8);
    expect(elements.some(e => e.classList.contains("swap-out"))).toBe(false);
    component.ngOnDestroy();
  });

  it("keeps every job once in the party however fast the formations are skipped", () => {
    const component = build();
    attach(component);
    component.ngAfterViewInit();
    jest.advanceTimersByTime(500);
    // a skip every 100ms: swaps come round every 300ms, faster than one takes
    for (let i = 0; i < 120; i++) {
      component.skip();
      jest.advanceTimersByTime(100);
      expect(new Set(component.dancers.map(d => d.icon)).size).toBe(8);
    }
    jest.advanceTimersByTime(5000);
    expect(new Set(component.dancers.map(d => d.icon)).size).toBe(8);
    component.ngOnDestroy();
  });

  it("skips to another formation on a click", () => {
    const component = build();
    attach(component);
    component.ngAfterViewInit();
    jest.advanceTimersByTime(1000);
    const before = component.stage.nativeElement.dataset.formation;
    component.skip();
    expect(component.stage.nativeElement.dataset.formation).not.toBe(before);
    component.ngOnDestroy();
  });
});
