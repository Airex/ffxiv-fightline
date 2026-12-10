import { ElementRef, NgZone, QueryList, Renderer2 } from "@angular/core";
import { Observable, of, throwError } from "rxjs";
import { delay } from "rxjs/operators";
import { Zone } from "../../../core/FFLogs";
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

const ZONES = [{
  id: 62, name: "AAC Light-heavyweight (Savage)", frozen: false, brackets: { min: 7, max: 7.4, bucket: 0.1 }, partitions: [],
  encounters: [{ id: 93, name: "Black Cat" }, { id: 94, name: "Honey B. Lovely" }],
}] as Zone[];

const renderer = { createElement: (name: string) => document.createElement(name) } as unknown as Renderer2;

function build(lang = "en", zones: Observable<Zone[]> = of([])): JobDanceComponent {
  const gameService = { jobRegistry: { getJobs: () => JOBS }, dataService: { getZones: () => zones } } as never;
  const translate = { getCurrentLang: () => lang, instant: (key: string) => key } as never;
  const cdr = { detectChanges: jest.fn() } as never;
  return new JobDanceComponent(gameService, translate, zone, cdr, renderer);
}

const roleOf = (icon: string) => JOBS.find(j => j.icon === icon).role;

/** Gives the component a stage and one element per dancer, as the template would. */
function attach(component: JobDanceComponent): HTMLElement[] {
  component.stage = new ElementRef(document.createElement("div"));
  const elements = component.dancers.map(() => document.createElement("div"));
  const list = new QueryList<ElementRef<HTMLElement>>();
  list.reset(elements.map(e => new ElementRef(e)));
  component.dancerElements = list;
  const ref = <T extends HTMLElement>(tag = "div") => new ElementRef(document.createElement(tag) as T);
  component.floor = ref();
  component.fx = ref();
  component.boss = ref();
  component.bossBody = ref();
  component.bossIcon = ref<HTMLImageElement>("img");
  component.bossName = ref();
  component.bossHp = ref();
  component.bossLag = ref();
  component.bossPercent = ref();
  component.castBar = ref();
  component.castName = ref();
  component.castFill = ref();
  return elements;
}

/** jsdom never loads images: this one loads, or fails, as soon as it is given a source. */
function fakeImages(load: (src: string) => boolean): () => void {
  const original = window.Image;
  class FakeImage {
    onload: (() => void) | null = null;
    onerror: (() => void) | null = null;
    set src(value: string) {
      const ok = load(value);
      setTimeout(() => (ok ? this.onload?.() : this.onerror?.()), 10);
    }
  }
  (window as unknown as { Image: unknown }).Image = FakeImage;
  return () => ((window as unknown as { Image: unknown }).Image = original);
}

/** The entry, then the formations danced before the first boss comes. */
const FIRST_FIGHT_MS = 450 + FORMATION_MS * 3 + 100;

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

  describe("boss fights", () => {
    let restore: () => void;
    afterEach(() => restore?.());

    it("spawns a raid boss of FFLogs after a few formations, then dances on when the fight is over", () => {
      restore = fakeImages(() => true);
      const component = build("en", of(ZONES));
      const elements = attach(component);
      component.ngAfterViewInit();

      jest.advanceTimersByTime(FIRST_FIGHT_MS);
      const stage = component.stage.nativeElement;
      expect(stage.dataset.fight).toBe("on");
      expect(["Black Cat", "Honey B. Lovely"]).toContain(component.bossName.nativeElement.textContent);
      expect(component.bossIcon.nativeElement.src).toMatch(/assets\.rpglogs\.com\/img\/ff\/bosses\/9[34]-icon\.jpg$/);

      // a click does not skip the fight, and the dance waits for it
      const formation = stage.dataset.formation;
      component.skip();
      jest.advanceTimersByTime(FORMATION_MS * 3);
      expect(stage.dataset.formation).toBe(formation);
      expect(stage.dataset.fight).toBe("on");

      // a fight lasts some 30 to 36 seconds, 12.5 of which have gone
      let waited = 0;
      while (stage.dataset.fight && waited < 45_000) {
        jest.advanceTimersByTime(250);
        waited += 250;
      }
      expect(waited).toBeGreaterThan(10_000);
      expect(stage.dataset.fight).toBeUndefined();
      expect(elements.some(e => e.classList.contains("dead"))).toBe(false);
      expect(component.fx.nativeElement.children).toHaveLength(0);
      expect(component.floor.nativeElement.children).toHaveLength(0);
      const afterFight = stage.dataset.formation;
      expect(["stack", "spread"]).toContain(afterFight);
      jest.advanceTimersByTime(FORMATION_MS);
      expect(stage.dataset.formation).not.toBe(afterFight);
      component.ngOnDestroy();
    });

    it("summons a boss at once on a flurry of clicks, with a portal while it loads", () => {
      restore = fakeImages(() => true);
      const component = build("en", of(ZONES).pipe(delay(1000)));
      attach(component);
      component.ngAfterViewInit();
      jest.advanceTimersByTime(500);
      const stage = component.stage.nativeElement;

      for (let i = 0; i < 4; i++) {
        component.skip();
        jest.advanceTimersByTime(100);
      }
      expect(stage.classList.contains("summoning")).toBe(false);
      component.skip();
      expect(stage.classList.contains("summoning")).toBe(true);
      expect(stage.dataset.fight).toBeUndefined();

      // the boss comes once the zones are in and its icon has loaded
      jest.advanceTimersByTime(1100);
      expect(stage.dataset.fight).toBe("on");
      expect(stage.classList.contains("summoning")).toBe(false);
      component.ngOnDestroy();
    });

    it("takes a few clicks, or slow ones, as formation skips", () => {
      restore = fakeImages(() => true);
      const component = build("en", of(ZONES));
      attach(component);
      component.ngAfterViewInit();
      jest.advanceTimersByTime(500);
      const stage = component.stage.nativeElement;
      for (let i = 0; i < 4; i++) {
        component.skip();
        jest.advanceTimersByTime(200);
      }
      jest.advanceTimersByTime(1000);
      component.skip();
      jest.advanceTimersByTime(100);
      expect(stage.classList.contains("summoning")).toBe(false);
      expect(stage.dataset.fight).toBeUndefined();
      // the stage takes clicks for a moment after one, then leaves them to the icons again
      expect(stage.classList.contains("clicking")).toBe(true);
      jest.advanceTimersByTime(1500);
      expect(stage.classList.contains("clicking")).toBe(false);
      component.ngOnDestroy();
    });

    it("lets a boss go whose icon does not load, and dances on", () => {
      restore = fakeImages(() => false);
      const component = build("en", of(ZONES));
      attach(component);
      component.ngAfterViewInit();
      jest.advanceTimersByTime(FIRST_FIGHT_MS + FORMATION_MS * 2);
      expect(component.stage.nativeElement.dataset.fight).toBeUndefined();
      component.ngOnDestroy();
    });

    it("dances on when the zones cannot be had", () => {
      restore = fakeImages(() => true);
      const component = build("en", throwError(() => new Error("offline")));
      attach(component);
      component.ngAfterViewInit();
      jest.advanceTimersByTime(FIRST_FIGHT_MS + FORMATION_MS * 2);
      expect(component.stage.nativeElement.dataset.fight).toBeUndefined();
      component.ngOnDestroy();
    });

    it("ends the fight when the tab is hidden, and when the component goes", () => {
      restore = fakeImages(() => true);
      const component = build("en", of(ZONES));
      attach(component);
      component.ngAfterViewInit();
      jest.advanceTimersByTime(FIRST_FIGHT_MS + 3000);
      const stage = component.stage.nativeElement;
      expect(stage.dataset.fight).toBe("on");

      Object.defineProperty(document, "hidden", { configurable: true, get: () => true });
      document.dispatchEvent(new Event("visibilitychange"));
      delete (document as { hidden?: boolean }).hidden;
      expect(stage.dataset.fight).toBeUndefined();
      expect(component.fx.nativeElement.children).toHaveLength(0);

      component.ngOnDestroy();
      jest.advanceTimersByTime(120_000);
      expect(stage.dataset.fight).toBeUndefined();
    });
  });
});
