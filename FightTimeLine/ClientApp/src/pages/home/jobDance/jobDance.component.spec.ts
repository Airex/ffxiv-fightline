import { ElementRef, NgZone, QueryList, Renderer2 } from "@angular/core";
import { Observable, of, throwError } from "rxjs";
import { delay } from "rxjs/operators";
import { Zone } from "../../../core/FFLogs";
import { IJob, Role } from "../../../core/Models";
import { JobDanceComponent } from "./jobDance.component";
import { DancePoint, Rect, hideSpots, peekSpot, queueSpots } from "./jobDance.model";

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
const ICON = 44;
/** One move of the whole party in hiding: 1.1s, and seven more dancers 110ms apart. */
const HIDE_RUN = 1100 + 7 * 110;

const ZONES = [{
  id: 62, name: "AAC Light-heavyweight (Savage)", frozen: false, brackets: { min: 7, max: 7.4, bucket: 0.1 }, partitions: [],
  encounters: [{ id: 93, name: "Black Cat" }, { id: 94, name: "Honey B. Lovely" }],
}] as Zone[];

/** The stage in the corner, and the command bar left of it and lower, as on a wide screen. */
const STAGE: Rect = { left: 900, top: 120, width: 400, height: 230 };
const BAR: Rect = { left: 160, top: 310, width: 700, height: 52 };

const renderer = { createElement: (name: string) => document.createElement(name) } as unknown as Renderer2;

function build(lang = "en", zones: Observable<Zone[]> = of([])): JobDanceComponent {
  const gameService = { jobRegistry: { getJobs: () => JOBS }, dataService: { getZones: () => zones } } as never;
  const translate = { getCurrentLang: () => lang, instant: (key: string) => key } as never;
  const cdr = { detectChanges: jest.fn() } as never;
  return new JobDanceComponent(gameService, translate, zone, cdr, renderer);
}

const roleOf = (icon: string) => JOBS.find(j => j.icon === icon).role;

/** jsdom lays nothing out: the element reports the box given. */
function boxed<T extends HTMLElement>(element: T, box: Rect): T {
  element.getBoundingClientRect = () => ({
    ...box, x: box.left, y: box.top, right: box.left + box.width, bottom: box.top + box.height, toJSON: () => box,
  }) as DOMRect;
  return element;
}

/** A command bar with its input in the hero's text, on the page so that it can take the focus. */
function makeBar(): { bar: HTMLFormElement; input: HTMLInputElement } {
  const copy = document.createElement("div");
  const bar = boxed(document.createElement("form"), BAR);
  const input = document.createElement("input");
  bar.appendChild(input);
  copy.appendChild(bar);
  document.body.appendChild(copy);
  return { bar, input };
}

/** Gives the component a stage and one element per dancer, as the template would, and the bar. */
function attach(component: JobDanceComponent, bar?: HTMLElement): HTMLElement[] {
  const stage = boxed(document.createElement("div"), STAGE);
  component.stage = new ElementRef(stage);
  component.hideBehind = bar;
  const elements = component.dancers.map(() => {
    const dancer = document.createElement("div");
    dancer.className = "dancer";
    const icon = document.createElement("img");
    icon.className = "icon";
    dancer.appendChild(icon);
    stage.appendChild(dancer);
    return dancer;
  });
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

const key = (p: DancePoint) => `${p.x}%|${p.y}%`;
const pointOf = (e: HTMLElement) => `${e.style.getPropertyValue("--x")}|${e.style.getPropertyValue("--y")}`;
const SPOTS = hideSpots(BAR, STAGE, ICON, 8);
const peekers = (elements: HTMLElement[]) => elements.filter(e => e.classList.contains("peek"));
const click = (component: JobDanceComponent, target: Element) => component.onClick({ target } as unknown as Event);

/** Steps the fake clock until the test holds, for at most `ms`; returns the time it took. */
function waitFor(test: () => boolean, ms: number, step = 100): number {
  let waited = 0;
  while (!test() && waited < ms) {
    jest.advanceTimersByTime(step);
    waited += step;
  }
  return waited;
}

/** Starts the component with Math.random held low until its first outing, which is then a boss fight. */
function startWithFight(component: JobDanceComponent): void {
  const random = jest.spyOn(Math, "random").mockReturnValue(0.01);
  component.ngAfterViewInit();
  // the outing comes after 120s + 0.01 of the 60s range
  jest.advanceTimersByTime(120_700);
  random.mockRestore();
}

/** Waits for a dancer to peek, clicks it, and waits until the party dances. */
function findParty(component: JobDanceComponent, elements: HTMLElement[]): void {
  waitFor(() => peekers(elements).length > 0, 21_000);
  click(component, peekers(elements)[0].querySelector(".icon"));
  waitFor(() => component.stage.nativeElement.dataset.mode === "dance", 5000);
}

describe("JobDanceComponent", () => {
  let bar: HTMLFormElement;
  let input: HTMLInputElement;
  let restore: (() => void) | undefined;

  beforeEach(() => {
    jest.useFakeTimers();
    ({ bar, input } = makeBar());
  });

  afterEach(() => {
    restore?.();
    restore = undefined;
    bar.parentElement?.remove();
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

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

  it("starts hidden behind the bar, each dancer on a spot of its own, and dances no formation for 100 s", () => {
    const component = build();
    const elements = attach(component, bar);
    component.ngAfterViewInit();
    const stage = component.stage.nativeElement;
    expect(stage.dataset.mode).toBe("hide");
    expect(new Set(elements.map(pointOf))).toEqual(new Set(SPOTS.map(key)));
    // placed with transitions off, and on again
    expect(stage.classList.contains("still")).toBe(false);

    const formation = stage.dataset.formation;
    for (let t = 0; t < 100_000; t += 500) {
      jest.advanceTimersByTime(500);
      expect(stage.dataset.mode).toBe("hide");
      expect(stage.dataset.formation).toBe(formation);
    }
    component.ngOnDestroy();
  });

  it("hides behind the bar, and peeks over it, with the icons of a stage the page scaled down", () => {
    const scaled: Rect = { ...STAGE, width: STAGE.width * 0.7, height: STAGE.height * 0.7 };
    const spots = hideSpots(BAR, scaled, ICON * 0.7, 8);
    const component = build();
    const elements = attach(component, bar);
    const stage = boxed(component.stage.nativeElement, scaled);
    Object.defineProperty(stage, "offsetWidth", { get: () => STAGE.width });
    component.ngAfterViewInit();
    expect(new Set(elements.map(pointOf))).toEqual(new Set(spots.map(key)));
    // not where icons of the full size would be
    expect(spots.map(key)).not.toEqual(hideSpots(BAR, scaled, ICON, 8).map(key));

    waitFor(() => peekers(elements).length > 0, 21_000);
    const out = spots.flatMap(spot => (["top", "end"] as const).map(side => key(peekSpot(spot, side, BAR, scaled, ICON * 0.7))));
    expect(out).toContain(pointOf(peekers(elements)[0]));
    component.ngOnDestroy();
  });

  it("follows the bar when the text round it reflows, and stops watching when destroyed", () => {
    const observed: Element[] = [];
    let reflow: () => void = () => undefined;
    const disconnect = jest.fn();
    class FakeResizeObserver {
      constructor(callback: () => void) {
        reflow = callback;
      }
      observe(target: Element) {
        observed.push(target);
      }
      disconnect() {
        disconnect();
      }
    }
    const global = globalThis as unknown as { ResizeObserver?: unknown };
    const original = global.ResizeObserver;
    global.ResizeObserver = FakeResizeObserver;
    try {
      const component = build();
      const elements = attach(component, bar);
      component.ngAfterViewInit();
      expect(observed).toEqual([bar.parentElement]);
      expect(new Set(elements.map(pointOf))).toEqual(new Set(SPOTS.map(key)));

      // the translated headline comes in: the bar is 32 px lower
      const moved: Rect = { ...BAR, top: BAR.top + 32 };
      boxed(bar, moved);
      reflow();
      const spots = hideSpots(moved, STAGE, ICON, 8);
      expect(new Set(elements.map(pointOf))).toEqual(new Set(spots.map(key)));
      expect(new Set(elements.map(e => e.style.getPropertyValue("--y")))).toEqual(new Set([spots[0].y + "%"]));
      expect(spots[0].y).toBeGreaterThan(SPOTS[0].y);

      component.ngOnDestroy();
      expect(disconnect).toHaveBeenCalled();
    } finally {
      global.ResizeObserver = original;
    }
  });

  it("peeks out over the bar within 8 to 20 s, and ducks back to its spot", () => {
    const component = build();
    const elements = attach(component, bar);
    component.ngAfterViewInit();
    const home = elements.map(pointOf);

    const waited = waitFor(() => peekers(elements).length > 0, 21_000);
    expect(waited).toBeGreaterThanOrEqual(8000 - 100);
    expect(waited).toBeLessThanOrEqual(20_000);
    const out = peekers(elements);
    expect(out.length).toBeGreaterThanOrEqual(1);
    expect(out.length).toBeLessThanOrEqual(2);
    for (const peeker of out) {
      const slot = elements.indexOf(peeker);
      const spot = SPOTS.find(s => key(s) === home[slot]);
      const top = key(peekSpot(spot, "top", BAR, STAGE, ICON));
      const end = key(peekSpot(spot, "end", BAR, STAGE, ICON));
      expect([top, end]).toContain(pointOf(peeker));
      // only the dancer at the right-most spot looks out of the bar's end
      if (pointOf(peeker) === end) {
        expect(spot).toBe(SPOTS[7]);
      }
    }
    // the others stay where they are
    elements.filter(e => !out.includes(e)).forEach(e => expect(pointOf(e)).toBe(home[elements.indexOf(e)]));

    // out, a look left and right, and back down: some 2 s in all
    jest.advanceTimersByTime(2000);
    expect(peekers(elements)).toHaveLength(0);
    expect(elements.map(pointOf)).toEqual(home);
    component.ngOnDestroy();
  });

  it("does not peek while the bar has text in it or the focus, and a focus ducks a peek at once", () => {
    const component = build();
    const elements = attach(component, bar);
    component.ngAfterViewInit();
    const home = elements.map(pointOf);

    input.value = "a plan";
    expect(waitFor(() => peekers(elements).length > 0, 30_000)).toBe(30_000);
    input.value = "";
    input.focus();
    expect(document.activeElement).toBe(input);
    expect(waitFor(() => peekers(elements).length > 0, 30_000)).toBe(30_000);
    input.blur();

    waitFor(() => peekers(elements).length > 0, 21_000);
    const out = peekers(elements);
    expect(out.length).toBeGreaterThan(0);
    input.focus();
    // straight back to the spot, and the class goes once it is down
    out.forEach(e => expect(pointOf(e)).toBe(home[elements.indexOf(e)]));
    jest.advanceTimersByTime(400);
    expect(peekers(elements)).toHaveLength(0);
    component.ngOnDestroy();
  });

  it("does not peek or come out while the tab is hidden", () => {
    const component = build();
    const elements = attach(component, bar);
    Object.defineProperty(document, "hidden", { configurable: true, get: () => true });
    try {
      component.ngAfterViewInit();
      expect(waitFor(() => peekers(elements).length > 0 || component.stage.nativeElement.dataset.mode !== "hide", 200_000, 250))
        .toBe(200_000);
    } finally {
      delete (document as { hidden?: boolean }).hidden;
    }
    // the outing comes once the tab shows
    expect(waitFor(() => component.stage.nativeElement.dataset.mode === "dance", 10_000)).toBeLessThanOrEqual(5000 + HIDE_RUN + 100);
    component.ngOnDestroy();
  });

  it("comes out after 2 to 3 minutes by way of the line-up, dances five formations, then hides again", () => {
    // held at 0.5: the outing comes after 150 s, and it is a dance
    jest.spyOn(Math, "random").mockReturnValue(0.5);
    const component = build();
    const elements = attach(component, bar);
    component.ngAfterViewInit();
    const stage = component.stage.nativeElement;

    jest.advanceTimersByTime(150_000 + 100);
    // out of the bar's end to the line-up first, still in hiding
    expect(stage.dataset.mode).toBe("hide");
    expect(new Set(elements.map(pointOf))).toEqual(new Set(queueSpots(BAR, STAGE, ICON, 8).map(key)));

    jest.advanceTimersByTime(HIDE_RUN);
    expect(stage.dataset.mode).toBe("dance");
    const seen = [stage.dataset.formation];
    const danced = waitFor(() => {
      if (stage.dataset.formation !== seen[seen.length - 1]) {
        seen.push(stage.dataset.formation);
      }
      return stage.dataset.mode === "hide";
    }, 30_000);
    expect(seen).toHaveLength(5);
    expect(danced).toBeGreaterThanOrEqual(FORMATION_MS * 5 - 200);
    expect(danced).toBeLessThanOrEqual(FORMATION_MS * 5 + 200);

    // by way of the line-up again, then each to a spot of its own
    jest.advanceTimersByTime(HIDE_RUN * 2);
    expect(new Set(elements.map(pointOf))).toEqual(new Set(SPOTS.map(key)));
    component.ngOnDestroy();
  });

  it("swaps a dancer for another job of the same role every third formation", () => {
    const component = build();
    const elements = attach(component, bar);
    const before = component.dancers.map(d => d.icon);
    component.ngAfterViewInit();
    findParty(component, elements);
    const stage = component.stage.nativeElement;

    // the first and second formations: no swap yet
    const formations = [stage.dataset.formation];
    waitFor(() => {
      if (stage.dataset.formation !== formations[formations.length - 1]) {
        formations.push(stage.dataset.formation);
      }
      return elements.some(e => e.classList.contains("swap-out"));
    }, FORMATION_MS * 3, 50);
    // the third formation swaps three beats in; the leaving dancer is marked first
    expect(formations).toHaveLength(3);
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

  it("keeps every job once in its role however fast the formations are skipped", () => {
    const component = build();
    const elements = attach(component, bar);
    const roles = component.dancers.map(d => roleOf(d.icon));
    const first = component.dancers.map(d => d.icon);
    component.ngAfterViewInit();
    const stage = component.stage.nativeElement;
    // ten minutes: every head that peeks is found, and each dance is skipped through at once.
    // From the second outing on, two swap rounds then come 300 ms apart, before the first is done.
    let skips = 0;
    for (let t = 0; t < 600_000; t += 100) {
      if (stage.dataset.mode === "hide") {
        skips = 0;
        if (peekers(elements).length) {
          click(component, peekers(elements)[0].querySelector(".icon"));
        }
      } else if (stage.dataset.mode === "dance" && skips < 4) {
        skips++;
        click(component, elements[0].querySelector(".icon"));
      }
      jest.advanceTimersByTime(100);
      expect(new Set(component.dancers.map(d => d.icon)).size).toBe(8);
    }
    expect(component.dancers.map(d => roleOf(d.icon))).toEqual(roles);
    expect(component.dancers.map(d => d.icon)).not.toEqual(first);
    component.ngOnDestroy();
  });

  it("brings the party out at once when a dancer that peeks out is clicked", () => {
    const component = build();
    const elements = attach(component, bar);
    component.ngAfterViewInit();
    const stage = component.stage.nativeElement;

    // a click on the stage while all hide finds nobody
    click(component, stage);
    expect(stage.dataset.mode).toBe("hide");

    waitFor(() => peekers(elements).length > 0, 21_000);
    const peeker = peekers(elements)[0];
    click(component, peeker.querySelector(".icon"));
    expect(peeker.classList.contains("found")).toBe(true);
    expect(waitFor(() => stage.dataset.mode === "dance", 5000)).toBeLessThanOrEqual(BEAT + HIDE_RUN + 100);

    // the next outing is two or three minutes after this dance ends
    waitFor(() => stage.dataset.mode === "hide", 30_000);
    expect(waitFor(() => stage.dataset.mode !== "hide", 119_000, 500)).toBe(119_000);
    component.ngOnDestroy();
  });

  it("skips to another formation on a click in the dance", () => {
    const component = build();
    const elements = attach(component, bar);
    component.ngAfterViewInit();
    findParty(component, elements);
    const stage = component.stage.nativeElement;
    const before = stage.dataset.formation;
    click(component, elements[0].querySelector(".icon"));
    expect(stage.dataset.formation).not.toBe(before);
    component.ngOnDestroy();
  });

  it("stops its timers when destroyed", () => {
    const component = build();
    attach(component, bar);
    component.ngAfterViewInit();
    component.ngOnDestroy();
    expect(jest.getTimerCount()).toBe(0);
    const stage = component.stage.nativeElement;
    const before = stage.dataset.formation;
    jest.advanceTimersByTime(300_000);
    expect(stage.dataset.formation).toBe(before);
    expect(stage.dataset.mode).toBe("hide");
  });

  it("keeps one still picture with reduced motion: all behind the bar, one head over it, no timer", () => {
    const matchMedia = window.matchMedia;
    window.matchMedia = ((query: string) => ({ matches: query.includes("reduce") })) as unknown as typeof window.matchMedia;
    try {
      const component = build();
      const elements = attach(component, bar);
      component.ngAfterViewInit();
      expect(jest.getTimerCount()).toBe(0);
      const out = peekers(elements);
      expect(out).toHaveLength(1);
      const spots = SPOTS.map(key);
      const tops = SPOTS.map(s => key(peekSpot(s, "top", BAR, STAGE, ICON)));
      expect(tops).toContain(pointOf(out[0]));
      const others = elements.filter(e => e !== out[0]).map(pointOf);
      others.forEach(p => expect(spots).toContain(p));
      expect(new Set(others).size).toBe(7);

      // a click does nothing, and nothing moves
      const still = elements.map(pointOf);
      click(component, out[0].querySelector(".icon"));
      jest.advanceTimersByTime(300_000);
      expect(component.stage.nativeElement.dataset.mode).toBe("hide");
      expect(elements.map(pointOf)).toEqual(still);
      component.ngOnDestroy();
    } finally {
      window.matchMedia = matchMedia;
    }
  });

  it("fades out in place, with no peeks, when there is no bar to hide behind", () => {
    const component = build();
    const elements = attach(component);
    component.ngAfterViewInit();
    const stage = component.stage.nativeElement;
    expect(stage.dataset.mode).toBe("hide");
    expect(stage.classList.contains("fade")).toBe(true);
    expect(waitFor(() => peekers(elements).length > 0, 100_000, 250)).toBe(100_000);

    // the outing fades in where the party dances
    waitFor(() => stage.dataset.mode === "dance", 81_000);
    expect(stage.dataset.mode).toBe("dance");
    expect(stage.classList.contains("fade")).toBe(false);
    waitFor(() => stage.dataset.mode === "hide", 30_000);
    expect(stage.classList.contains("fade")).toBe(true);
    component.ngOnDestroy();
  });

  describe("boss fights", () => {
    it("now and then fights a raid boss of FFLogs instead of dancing, then hides after a pose", () => {
      restore = fakeImages(() => true);
      const component = build("en", of(ZONES));
      const elements = attach(component, bar);
      startWithFight(component);
      const stage = component.stage.nativeElement;

      waitFor(() => stage.dataset.fight === "on", 5000);
      expect(stage.dataset.fight).toBe("on");
      expect(stage.dataset.mode).toBe("fight");
      expect(["Black Cat", "Honey B. Lovely"]).toContain(component.bossName.nativeElement.textContent);
      expect(component.bossIcon.nativeElement.src).toMatch(/assets\.rpglogs\.com\/img\/ff\/bosses\/9[34]-icon\.jpg$/);

      // a click does not skip the fight
      click(component, elements[0].querySelector(".icon"));
      expect(stage.dataset.fight).toBe("on");

      // a fight lasts some 30 to 36 seconds
      const waited = waitFor(() => !stage.dataset.fight, 45_000, 250);
      expect(waited).toBeGreaterThan(20_000);
      expect(stage.dataset.fight).toBeUndefined();
      expect(elements.some(e => e.classList.contains("dead"))).toBe(false);
      expect(component.fx.nativeElement.children).toHaveLength(0);
      expect(component.floor.nativeElement.children).toHaveLength(0);
      expect(stage.dataset.mode).toBe("dance");
      expect(["stack", "spread"]).toContain(stage.dataset.formation);

      // the pose holds for one formation, then the party hides
      const pose = stage.dataset.formation;
      jest.advanceTimersByTime(FORMATION_MS - 200);
      expect(stage.dataset.formation).toBe(pose);
      expect(stage.dataset.mode).toBe("dance");
      jest.advanceTimersByTime(400);
      expect(stage.dataset.mode).toBe("hide");
      jest.advanceTimersByTime(HIDE_RUN * 2);
      expect(new Set(elements.map(pointOf))).toEqual(new Set(SPOTS.map(key)));
      component.ngOnDestroy();
    });

    it("lets a boss go whose icon does not load, and dances instead", () => {
      restore = fakeImages(() => false);
      const component = build("en", of(ZONES));
      attach(component, bar);
      startWithFight(component);
      const stage = component.stage.nativeElement;
      jest.advanceTimersByTime(HIDE_RUN + 100);
      expect(stage.dataset.mode).toBe("dance");
      const seen = [stage.dataset.formation];
      waitFor(() => {
        if (stage.dataset.formation !== seen[seen.length - 1]) {
          seen.push(stage.dataset.formation);
        }
        expect(stage.dataset.fight).toBeUndefined();
        return stage.dataset.mode === "hide";
      }, 30_000);
      expect(seen).toHaveLength(5);
      expect(stage.classList.contains("summoning")).toBe(false);
      component.ngOnDestroy();
    });

    it("dances instead when the zones cannot be had", () => {
      restore = fakeImages(() => true);
      const component = build("en", throwError(() => new Error("offline")));
      attach(component, bar);
      startWithFight(component);
      const stage = component.stage.nativeElement;
      jest.advanceTimersByTime(HIDE_RUN + 100);
      expect(stage.dataset.mode).toBe("dance");
      expect(stage.classList.contains("summoning")).toBe(false);
      expect(waitFor(() => stage.dataset.mode === "hide", 30_000)).toBeLessThanOrEqual(FORMATION_MS * 5 + 200);
      expect(stage.dataset.fight).toBeUndefined();
      component.ngOnDestroy();
    });

    it("summons a boss on five quick clicks from hiding, the first on a dancer that peeks out", () => {
      restore = fakeImages(() => true);
      const component = build("en", of(ZONES));
      const elements = attach(component, bar);
      component.ngAfterViewInit();
      const stage = component.stage.nativeElement;

      waitFor(() => peekers(elements).length > 0, 21_000);
      click(component, peekers(elements)[0].querySelector(".icon"));
      for (let i = 0; i < 3; i++) {
        jest.advanceTimersByTime(100);
        click(component, stage);
      }
      expect(stage.classList.contains("summoning")).toBe(false);
      jest.advanceTimersByTime(100);
      click(component, stage);
      expect(stage.classList.contains("summoning")).toBe(true);

      // the boss comes once the party is out
      expect(waitFor(() => stage.dataset.fight === "on", 5000)).toBeLessThanOrEqual(BEAT + HIDE_RUN + 200);
      expect(stage.classList.contains("summoning")).toBe(false);
      component.ngOnDestroy();
    });

    it("summons a boss at once on a flurry of clicks in the dance, with a portal while it loads", () => {
      restore = fakeImages(() => true);
      const component = build("en", of(ZONES).pipe(delay(1000)));
      const elements = attach(component, bar);
      component.ngAfterViewInit();
      findParty(component, elements);
      const stage = component.stage.nativeElement;

      for (let i = 0; i < 4; i++) {
        click(component, elements[0].querySelector(".icon"));
        jest.advanceTimersByTime(100);
      }
      expect(stage.classList.contains("summoning")).toBe(false);
      click(component, elements[0].querySelector(".icon"));
      expect(stage.classList.contains("summoning")).toBe(true);
      expect(stage.dataset.fight).toBeUndefined();

      // the boss comes once the zones are in and its icon has loaded
      jest.advanceTimersByTime(1100);
      expect(stage.dataset.fight).toBe("on");
      expect(stage.classList.contains("summoning")).toBe(false);
      component.ngOnDestroy();
    });

    it("takes a few clicks, or slow ones, as formation skips, the fifth skip back into hiding", () => {
      restore = fakeImages(() => true);
      const component = build("en", of(ZONES));
      const elements = attach(component, bar);
      component.ngAfterViewInit();
      findParty(component, elements);
      const stage = component.stage.nativeElement;
      for (let i = 0; i < 4; i++) {
        click(component, elements[0].querySelector(".icon"));
        jest.advanceTimersByTime(200);
      }
      expect(stage.dataset.mode).toBe("dance");
      jest.advanceTimersByTime(1000);
      click(component, elements[0].querySelector(".icon"));
      jest.advanceTimersByTime(100);
      expect(stage.classList.contains("summoning")).toBe(false);
      expect(stage.dataset.fight).toBeUndefined();
      // five formations were danced: the skip sends the party into hiding
      expect(stage.dataset.mode).toBe("hide");
      // the stage takes clicks for a moment after one, then leaves them to the icons again
      expect(stage.classList.contains("clicking")).toBe(true);
      jest.advanceTimersByTime(1500);
      expect(stage.classList.contains("clicking")).toBe(false);
      component.ngOnDestroy();
    });

    it("ends the fight when the tab is hidden, and when the component goes", () => {
      restore = fakeImages(() => true);
      const component = build("en", of(ZONES));
      attach(component, bar);
      startWithFight(component);
      const stage = component.stage.nativeElement;
      waitFor(() => stage.dataset.fight === "on", 5000);
      jest.advanceTimersByTime(3000);
      expect(stage.dataset.fight).toBe("on");

      Object.defineProperty(document, "hidden", { configurable: true, get: () => true });
      document.dispatchEvent(new Event("visibilitychange"));
      delete (document as { hidden?: boolean }).hidden;
      expect(stage.dataset.fight).toBeUndefined();
      expect(component.fx.nativeElement.children).toHaveLength(0);

      component.ngOnDestroy();
      expect(jest.getTimerCount()).toBe(0);
      jest.advanceTimersByTime(120_000);
      expect(stage.dataset.fight).toBeUndefined();
    });
  });
});
