import { mergeMap, of, Subject, throwError, timer } from "rxjs";
import { speedForGcd } from "../../core/Rotation/formulas";
import { loadRotationJob } from "../../core/Rotation/jobs";
import { POTION, RotationDoc, RotationJob } from "../../core/Rotation/model";
import { partyBuff, PARTY_BUFFS } from "../../core/Rotation/partyBuffs";
import { partyStatusIcon } from "../../core/Rotation/statusIcons";
import * as simulation from "../../core/Rotation/simulate";
import { simulate } from "../../core/Rotation/simulate";
import { packRotation, ROTATIONS_KEY } from "../../core/Rotation/storage";
import { DRK as A, exampleOf } from "../../core/Rotation/testing";
import type { PublishedRotation } from "../../core/RotationGallery";
import type { PublishRotationData } from "../../dialogs/publishRotationDialog/publishRotation.model";
import { CURRENT_KEY, RotationComponent } from "./rotation.component";
import { clockTenths, dropIndex, gapDrop, toX, VIEW_KEY } from "./rotation.view";

// the project has no @types/node: what the specs use of Node
declare const __dirname: string;
declare function require(id: string): any;

/** The page built by hand, with the services it needs replaced by what a test can look into. */
function build() {
  const data: Record<string, unknown> = {};
  const storage = {
    getObject: <T>(key: string) => data[key] as T,
    setObject: (key: string, value: object) => (data[key] = JSON.parse(JSON.stringify(value))),
    getString: (key: string) => (data[key] as string) ?? null,
    setString: (key: string, value: string) => (data[key] = value),
  };
  const changed = new Subject<string>();
  const language = { current: "en", changed };
  const translate = { instant: (key: string, params?: object) => (params ? `${key} ${JSON.stringify(params)}` : key) };
  const notification = { success: jest.fn(), info: jest.fn(), warn: jest.fn(), error: jest.fn() };
  const dialogs = { openHelp: jest.fn(), openRotationImport: jest.fn(), openRotationImage: jest.fn().mockResolvedValue(undefined), openPublishRotation: jest.fn().mockResolvedValue(undefined), confirm: jest.fn() };
  const cdr = { markForCheck: jest.fn() };
  const gameService = {
    jobRegistry: {
      getJobs: () => [{ name: "DRK", icon: "drk.png" }, { name: "SCH", icon: "sch.png" }, { name: "WAR", icon: "war.png" }],
      getAbilityForJob: (job: string, name: string) => (name === "Chain Stratagem" ? { translation: { en: name, de: "Kettenstrategem" }, icon: "chain.png" } : undefined),
    },
  };
  const gallery = { get: jest.fn(), seen: jest.fn(() => of(undefined)) };
  const page = new RotationComponent(
    storage as any, language as any, translate as any, notification as any, dialogs as any, cdr as any, gameService as any, gallery as any
  );
  return { page, data, changed, notification, dialogs, gallery };
}

const press = (x = 0, y = 0, button = 0) => ({ button, clientX: x, clientY: y, preventDefault: () => undefined } as unknown as PointerEvent);
const move = (x: number, y: number) => window.dispatchEvent(new MouseEvent("pointermove", { clientX: x, clientY: y }));
const release = (target: EventTarget = window) => target.dispatchEvent(new MouseEvent("pointerup", { bubbles: true }));
const ids = (doc: RotationDoc) => doc.steps.map((s) => s.a);

/**
 * A track for the page that finds drops after the pull as the real one does (`gapDrop`, else
 * `dropIndex`), a point's x being its time in hundredths of a second; `seen` gets what the page
 * says is dragged.
 */
function zonedTrack(page: RotationComponent, half: number, seen: unknown[] = []) {
  return {
    dropAt: (x: number, _y: number, steps: number, loopStart: number, dragged?: unknown) => {
      seen.push(dragged);
      const time = x / 100;
      const target = gapDrop(page.result, time, steps, loopStart, half, dragged as any) ?? { ...dropIndex(page.result, time, steps, loopStart, half), wantsLate: false };
      return { part: "main", ...target, x: 0 };
    },
    nudge: () => undefined,
    reveal: () => undefined,
  } as any;
}

describe("RotationComponent", () => {
  let job: RotationJob;
  beforeAll(async () => {
    job = await loadRotationJob("DRK");
  });
  afterEach(() => {
    window.location.hash = "";
    jest.useRealTimers();
  });

  /** The page opened and switched to Dark Knight, the job these tests know by heart. */
  async function opened() {
    const made = build();
    await made.page.ngOnInit();
    await made.page.newRotation("DRK");
    return made;
  }

  it("opens on an empty rotation of the first job, and makes a new one for another", async () => {
    const first = build();
    await first.page.ngOnInit();
    expect(first.page.job.job).toBe("PLD");
    expect(first.page.jobChoices.map((c) => c.job)).toEqual(["PLD", "WAR", "DRK", "GNB", "WHM", "SCH", "AST", "SGE", "MNK", "DRG", "NIN", "SAM", "RPR", "VPR", "BRD", "MCH", "DNC", "BLM", "SMN", "RDM", "PCT"]);
    // a Paladin has no gauge the planner counts; its usual opener starts with a Holy Spirit cast before the pull
    expect(first.page.result.series).toEqual([]);
    first.page.loadExample();
    expect(first.page.result.errors).toBe(0);
    expect(first.page.result.placed[0]).toMatchObject({ part: "prepull", at: -1.75, cast: 1.5 });
    first.page.ngOnDestroy();

    const { page } = await opened();
    expect(page.loading).toBe(false);
    expect(page.job.job).toBe("DRK");
    expect(page.isEmpty).toBe(true);
    expect(page.result.placed).toEqual([]);
    expect(page.groups.map((g) => g.key)).toEqual(["gcd", "ogcd", "other"]);
    expect(page.groups[1].actions.some((a) => a.id === POTION)).toBe(true);
    expect(page.jobIcon).toBe("drk.png");
    expect(page.buffJobs.map((j) => j.job)).toEqual(["SCH"]);
    page.ngOnDestroy();
  });

  it("starts from the usual opener, and takes it back", async () => {
    const { page } = await opened();
    page.loadExample();
    expect(page.result.errors).toBe(0);
    expect(page.doc.steps.length).toBe(20);
    expect(page.warnings).toEqual([]);
    expect(page.canUndo).toBe(true);
    page.undo();
    expect(page.isEmpty).toBe(true);
    page.redo();
    expect(page.doc.prepull.length).toBe(3);
    page.ngOnDestroy();
  });

  it("sets the speed for an opener made for a global cooldown, in the same step, and says so", async () => {
    const made = build();
    const { page, notification } = made;
    await page.ngOnInit();
    await page.newRotation("BRD");
    expect(page.gcd).toBe("2.50");
    // the Adjusted Standard Opener is made for 2.48
    expect(page.openers[0].gcd).toBe(2.48);
    expect(page.openerGcd(page.openers[0])).toBe('rotation.examples.gcd {"gcd":"2.48"}');
    page.loadExample(0);
    const speed = page.doc.settings.stats.speed;
    expect(page.gcd).toBe("2.48");
    expect(speed).toBe(speedForGcd(2.48));
    expect(page.result.errors).toBe(0);
    expect(notification.info).toHaveBeenCalledWith(
      `rotation.examples.speedSet {"stat":"rotation.settings.skillSpeed","speed":${speed},"gcd":"2.48"}`,
      4000
    );
    // one step back takes the opener and the speed together
    page.undo();
    expect(page.isEmpty).toBe(true);
    expect(page.gcd).toBe("2.50");
    page.ngOnDestroy();
  });

  it("takes a gear set as one step to undo, and marks it as changed when an opener sets the speed", async () => {
    const { page } = build();
    await page.ngOnInit();
    await page.newRotation("BRD");
    const before = page.doc.settings;
    const gear = { page: "bis|brd|current", set: 0, name: "2.50" };
    page.onSettings({ stats: { ...before.stats, mainStat: 6400 }, gear });
    expect(page.doc.settings.gear).toEqual(gear);
    // an opener played at the rotation's own global cooldown changes no stat
    page.loadExample(2);
    expect(page.doc.settings.gear).toEqual(gear);
    page.loadExample(0);
    expect(page.doc.settings.gear).toEqual({ ...gear, edited: true });
    page.undo();
    expect(page.doc.settings.gear).toEqual(gear);
    page.undo();
    page.undo();
    expect(page.doc.settings).toEqual(before);
    page.ngOnDestroy();
  });

  it("leaves the speed alone when the opener's global cooldown is already the rotation's", async () => {
    const { page, notification } = build();
    await page.ngOnInit();
    await page.newRotation("BRD");
    const stats = page.doc.settings.stats;
    // the 3-6-9 Opener is played at 2.50, which the default stats give
    expect(page.openers[2].gcd).toBe(2.5);
    page.loadExample(2);
    expect(page.doc.settings.stats).toBe(stats);
    expect(notification.info).not.toHaveBeenCalled();
    // and an opener made for any speed does not change it either
    await page.newRotation("DRK");
    expect(page.openerGcd(page.openers[0])).toBe("");
    page.loadExample();
    expect(notification.info).not.toHaveBeenCalled();
    page.ngOnDestroy();
  });

  it("adds an ability clicked on the bar after the selected step, or at the end", async () => {
    const { page } = await opened();
    const hardSlash = job.byId.get(A.hardSlash);
    page.barDown(press(), hardSlash);
    release();
    page.barDown(press(), job.byId.get(A.souleater));
    release();
    expect(ids(page.doc)).toEqual([A.hardSlash, A.souleater]);
    expect(page.selected).toEqual({ part: "main", index: 1 });
    page.selected = { part: "main", index: 0 };
    page.barDown(press(), job.byId.get(A.syphon));
    release();
    expect(ids(page.doc)).toEqual([A.hardSlash, A.syphon, A.souleater]);
    // the right button does nothing
    page.barDown(press(0, 0, 2), hardSlash);
    expect(page.drag).toBeNull();
    page.ngOnDestroy();
  });

  it("drops a dragged ability where the track says", async () => {
    const { page } = await opened();
    page.loadExample();
    const target = { part: "main", index: 2, intoLoop: false, x: 0 };
    page.track = { dropAt: () => target, nudge: () => undefined, reveal: () => undefined } as any;
    page.barDown(press(10, 10), job.byId.get(A.rampart));
    move(60, 60);
    expect(page.drag.moved).toBe(true);
    expect(page.drop).toMatchObject({ part: "main", index: 2, intoLoop: false });
    release();
    expect(page.doc.steps[2].a).toBe(A.rampart);
    expect(page.selected).toEqual({ part: "main", index: 2 });
    expect(page.drag).toBeNull();
    page.ngOnDestroy();
  });

  it("moves a step, takes it before the pull, and brings it back", async () => {
    const { page } = await opened();
    page.loadExample();
    let target: any = { part: "main", index: 5, intoLoop: false, x: 0 };
    page.track = { dropAt: () => target, nudge: () => undefined, reveal: () => undefined } as any;
    const first = page.result.placed.find((p) => p.part === "opener");
    page.stepDown({ event: press(5, 5), placed: first });
    move(80, 5);
    release();
    expect(ids(page.doc).slice(0, 5)).toEqual([A.hardSlash, A.livingShadow, A.syphon, A.souleater, A.edge]);

    target = { part: "prepull", at: -0.7, x: 0 };
    page.stepDown({ event: press(5, 5), placed: page.result.placed.find((p) => p.part === "opener" && p.index === 4) });
    move(80, 5);
    release();
    expect(page.doc.prepull.map((s) => [s.a, s.at])).toContainEqual([A.edge, -0.7]);
    expect(page.doc.steps.length).toBe(19);

    // a step before the pull dragged along it changes its time
    target = { part: "prepull", at: -5, x: 0 };
    page.stepDown({ event: press(5, 5), placed: page.result.placed.find((p) => p.part === "prepull" && p.action.id === A.tbn) });
    move(80, 5);
    release();
    expect(page.doc.prepull.find((s) => s.a === A.tbn).at).toBe(-5);

    target = { part: "main", index: 0, intoLoop: false, x: 0 };
    page.stepDown({ event: press(5, 5), placed: page.result.placed.find((p) => p.part === "prepull" && p.action.id === A.edge) });
    move(80, 5);
    release();
    expect(page.doc.steps[0].a).toBe(A.edge);
    expect(page.doc.prepull.some((s) => s.a === A.edge)).toBe(false);
    page.ngOnDestroy();
  });

  it("selects a step that is pressed and not moved, and removes one dragged back onto the bar", async () => {
    const { page } = await opened();
    page.loadExample();
    page.track = { dropAt: (): null => null, nudge: () => undefined, reveal: () => undefined } as any;
    const placed = page.result.placed.find((p) => p.part === "opener" && p.index === 3);
    page.stepDown({ event: press(5, 5), placed });
    release();
    expect(page.selected).toEqual({ part: "main", index: 3 });
    expect(page.selectedPlaced).toBe(placed);

    const bar = document.createElement("div");
    bar.className = "rp-bar";
    document.body.appendChild(bar);
    page.stepDown({ event: press(5, 5), placed });
    move(80, 400);
    release(bar);
    expect(page.doc.steps.length).toBe(19);
    expect(page.selected).toBeNull();
    bar.remove();
    page.ngOnDestroy();
  });

  it("starts the loop where its flag is dropped, or at the selected step", async () => {
    const { page } = await opened();
    page.loadExample();
    expect(page.hasLoop).toBe(false);
    page.track = { dropAt: () => ({ part: "main", index: 12, intoLoop: false, x: 0 }), nudge: () => undefined, reveal: () => undefined } as any;
    page.loopDown(press(5, 5));
    move(90, 5);
    release();
    expect(page.doc.loopStart).toBe(12);
    expect(page.hasLoop).toBe(true);
    expect(page.result.loop.at).toBeCloseTo(14, 6);

    page.selected = { part: "main", index: 6 };
    page.toggleLoopHere();
    expect(page.doc.loopStart).toBe(6);
    expect(page.loopStartsAtSelected).toBe(true);
    page.toggleLoopHere();
    expect(page.hasLoop).toBe(false);
    page.ngOnDestroy();
  });

  it("tells what is wrong with the selected step, in the page's language", async () => {
    const { page } = await opened();
    page.loadExample();
    page.selected = { part: "main", index: 18 };
    page.barDown(press(), job.byId.get(A.bloodspiller));
    release();
    expect(page.errorCount).toBe(1);
    expect(page.selectedWarnings.length).toBe(1);
    expect(page.selectedWarnings[0].text).toContain("rotation.warning.needsResource");
    expect(page.selectedWarnings[0].text).toContain('"name":"Bloodspiller"');
    expect(page.selectedWarnings[0].text).toContain('"other":"Blood Gauge"');
    page.pickWarning(page.warnings[0]);
    expect(page.selected).toEqual({ part: "main", index: 19 });
    page.removeSelected();
    expect(page.warnings).toEqual([]);
    page.ngOnDestroy();
  });

  it("sets an option of a step and its time before the pull", async () => {
    const { page } = await opened();
    page.loadExample();
    page.selected = { part: "prepull", index: 0 };
    const option = job.byId.get(A.tbn).options[0];
    expect(page.optionOn(option)).toBe(true);
    page.toggleOption(option);
    expect(page.optionOn(option)).toBe(false);
    expect(page.doc.prepull[0].o).toEqual({ breaks: false });
    // without Dark Arts the opener's last Edge of Shadow has no MP
    expect(page.errorCount).toBe(1);
    page.toggleOption(option);
    expect(page.doc.prepull[0].o).toBeUndefined();
    page.setSelectedTime({ target: { value: "4.5" } } as unknown as Event);
    expect(page.doc.prepull[0].at).toBe(-4.5);
    page.ngOnDestroy();
  });

  it("weaves an ability alone between two GCDs late when it is dropped in the right half of its gap", async () => {
    const { page } = await opened();
    page.loadExample();
    let target: any = { part: "main", index: 3, intoLoop: false, x: 0, wantsLate: true };
    page.track = { dropAt: () => target, nudge: () => undefined, reveal: () => undefined } as any;
    const drag = (index: number) => {
      page.stepDown({ event: press(5, 5), placed: page.result.placed.find((p) => p.part === "opener" && p.index === index) });
      move(80, 5);
      release();
    };
    // Living Shadow, alone between Hard Slash and Syphon Strike: the same place, in the right half
    const order = ids(page.doc);
    const early = page.result.placed.find((p) => p.part === "opener" && p.index === 2).at;
    drag(2);
    expect(ids(page.doc)).toEqual(order);
    expect(page.doc.steps[2].o).toEqual({ late: true });
    expect(page.selected).toEqual({ part: "main", index: 2 });
    expect(page.selectedPlaced.late).toBe(true);
    expect(page.selectedPlaced.at).toBeGreaterThan(early);
    expect(page.lateWeaveOn).toBe(true);
    expect(page.result.errors).toBe(0);
    // the move and the option are one step to undo
    page.undo();
    expect(page.doc.steps[2].o).toBeUndefined();
    page.redo();
    expect(page.doc.steps[2].o).toEqual({ late: true });

    // back in the left half: early again
    target = { ...target, wantsLate: false };
    drag(2);
    expect(page.doc.steps[2].o).toBeUndefined();
    expect(page.result.placed.find((p) => p.part === "opener" && p.index === 2).at).toBeCloseTo(early, 6);
    // dropped where it is, as it is: nothing to undo; Undo takes back the drop before
    drag(2);
    page.undo();
    expect(page.doc.steps[2].o).toEqual({ late: true });
    page.redo();

    // Salted Earth shares its gap with Edge of Shadow: no late weave
    expect(page.doc.steps[7].a).toBe(A.saltedEarth);
    target = { part: "main", index: 8, intoLoop: false, x: 0, wantsLate: true };
    drag(7);
    expect(page.doc.steps[7].a).toBe(A.saltedEarth);
    expect(page.doc.steps[7].o).toBeUndefined();

    // from the bar into the right half of the empty gap between Syphon Strike and Souleater
    expect([page.doc.steps[3].a, page.doc.steps[4].a]).toEqual([A.syphon, A.souleater]);
    target = { part: "main", index: 4, intoLoop: false, x: 0, wantsLate: true };
    page.barDown(press(10, 10), job.byId.get(A.rampart));
    move(60, 60);
    release();
    expect(page.doc.steps[4]).toEqual({ a: A.rampart, o: { late: true } });
    expect(page.selectedPlaced.late).toBe(true);
    expect(page.result.errors).toBe(0);
    page.ngOnDestroy();
  });

  it("stands the drop's caret where the dropped ability really lands, as the simulation plays it", async () => {
    const { page } = await opened();
    page.loadExample();
    let target: any;
    page.track = { dropAt: () => target, nudge: () => undefined, reveal: () => undefined } as any;
    const opener = (index: number) => page.result.placed.find((p) => p.part === "opener" && p.pass === 0 && p.index === index);
    /** Drags Rampart from the bar to the target and tells the caret before it is let go; the drop stays. */
    const dropRampart = (to: object) => {
      target = { part: "main", intoLoop: false, x: 0, ...to };
      page.barDown(press(10, 10), job.byId.get(A.rampart));
      move(60, 60);
      const caret = page.drop;
      release();
      expect(page.doc.steps[page.selected.index].a).toBe(A.rampart);
      return { caret, landed: page.selectedPlaced };
    };

    // the empty gap between Syphon Strike and Souleater; in its left half Rampart goes right after
    // Syphon Strike, not before Souleater
    expect([page.doc.steps[3].a, page.doc.steps[4].a]).toEqual([A.syphon, A.souleater]);
    const syphon = opener(3);
    const souleater = opener(4);
    let { caret, landed } = dropRampart({ index: 4, wantsLate: false });
    expect(landed.at).toBeCloseTo(syphon.end, 6);
    expect(caret.x).toBeCloseTo(toX(page.scale, landed.at), 6);
    expect(caret.x).toBeLessThan(toX(page.scale, souleater.at) - 10);
    expect(caret).toMatchObject({ late: false, bad: false });
    page.undo();

    // in its right half Rampart is woven late: the caret stands there and says so
    ({ caret, landed } = dropRampart({ index: 4, wantsLate: true }));
    expect(landed.late).toBe(true);
    expect(landed.at).toBeGreaterThan(syphon.end + 0.1);
    expect(caret.x).toBeCloseTo(toX(page.scale, landed.at), 6);
    expect(caret).toMatchObject({ late: true, bad: false });
    page.undo();

    // in front of Living Shadow, which then shares the gap: not the last before the GCD, so no late
    // weave, asked or not, and the caret where Rampart is used, right after Hard Slash
    expect(page.doc.steps[2].a).toBe(A.livingShadow);
    ({ caret, landed } = dropRampart({ index: 2, wantsLate: true }));
    expect(landed.late).toBeFalsy();
    expect(landed.at).toBeCloseTo(opener(1).end, 6);
    expect(caret.x).toBeCloseTo(toX(page.scale, landed.at), 6);
    expect(caret).toMatchObject({ late: false, bad: false });
    page.undo();

    // Salted Earth and Edge of Shadow fill their gap: a third ability after them cannot be used
    expect([page.doc.steps[7].a, page.doc.steps[8].a, job.byId.get(page.doc.steps[9].a).gcd]).toEqual([A.saltedEarth, A.edge, true]);
    ({ caret, landed } = dropRampart({ index: 9, wantsLate: true }));
    expect(landed.ok).toBe(false);
    expect(caret).toMatchObject({ late: false, bad: true });
    page.undo();

    // a step dropped where it is, as it is, shows where it is
    const shadow = opener(2);
    target = { part: "main", index: 2, intoLoop: false, x: 0, wantsLate: false };
    page.stepDown({ event: press(5, 5), placed: shadow });
    move(80, 5);
    expect(page.drop).toMatchObject({ x: toX(page.scale, shadow.at), late: false, bad: false });
    release();
    page.ngOnDestroy();
  });

  it("drops in front of a late ability in the left half of its gap and behind it in the right half", async () => {
    const { page } = await opened();
    page.loadExample();
    const half = 0.4;
    const seen: unknown[] = [];
    page.track = zonedTrack(page, half, seen);
    const opener = (index: number) => page.result.placed.find((p) => p.part === "opener" && p.pass === 0 && p.index === index);
    // Living Shadow, alone between Hard Slash and Syphon Strike
    expect(page.doc.steps[2].a).toBe(A.livingShadow);
    const from = opener(1).at + half;
    const to = opener(3).at + half;
    const at = (share: number) => Math.round((from + (to - from) * share) * 100);

    // dragged into the right half of its own gap: woven late
    page.stepDown({ event: press(5, 5), placed: opener(2) });
    move(at(0.7), 5);
    expect(seen.pop()).toEqual({ part: "main", index: 2 });
    release();
    expect(page.doc.steps[2].o).toEqual({ late: true });
    expect(opener(2).late).toBe(true);

    /** Drags Rampart from the bar to a share of the gap; the caret before it is let go, and where it landed. */
    const dropRampart = (share: number) => {
      page.barDown(press(10, 10), job.byId.get(A.rampart));
      move(at(share), 60);
      expect(seen.pop()).toBeNull();
      const caret = page.drop;
      release();
      return { caret, landed: page.selectedPlaced };
    };
    // all of the left half goes in front of Living Shadow, though it stands late, near Syphon Strike
    for (const share of [0.1, 0.45]) {
      const { caret, landed } = dropRampart(share);
      expect(ids(page.doc).slice(1, 5)).toEqual([A.hardSlash, A.rampart, A.livingShadow, A.syphon]);
      expect(caret.x).toBeCloseTo(toX(page.scale, landed.at), 6);
      page.undo();
    }
    // and all of the right half behind it
    for (const share of [0.55, 0.9]) {
      const { caret, landed } = dropRampart(share);
      expect(ids(page.doc).slice(1, 5)).toEqual([A.hardSlash, A.livingShadow, A.rampart, A.syphon]);
      expect(caret.x).toBeCloseTo(toX(page.scale, landed.at), 6);
      page.undo();
    }
    expect(page.doc.steps[2].o).toEqual({ late: true });

    // Living Shadow dragged into the left half of its own gap: early again
    page.stepDown({ event: press(5, 5), placed: opener(2) });
    move(at(0.3), 5);
    release();
    expect(ids(page.doc).slice(1, 4)).toEqual([A.hardSlash, A.livingShadow, A.syphon]);
    expect(page.doc.steps[2].o).toBeUndefined();
    page.ngOnDestroy();
  });

  it("weaves a second ability late, apart from the first, when it is dropped behind it in the right half of the gap", async () => {
    const { page } = await opened();
    page.loadExample();
    const half = 0.4;
    page.track = zonedTrack(page, half);
    const opener = (index: number) => page.result.placed.find((p) => p.part === "opener" && p.pass === 0 && p.index === index);
    // Living Shadow, early and alone between Hard Slash and Syphon Strike
    expect(page.doc.steps[2].a).toBe(A.livingShadow);
    const shadowAt = opener(2).at;
    expect(opener(2).late).toBeUndefined();
    const from = opener(1).at + half;
    const to = opener(3).at + half;
    const at = (share: number) => Math.round((from + (to - from) * share) * 100);

    // Rampart from the bar into the right half: behind it, woven late, the first still early
    page.barDown(press(10, 10), job.byId.get(A.rampart));
    move(at(0.75), 60);
    const caret = page.drop as any;
    release();
    expect(ids(page.doc).slice(1, 5)).toEqual([A.hardSlash, A.livingShadow, A.rampart, A.syphon]);
    expect(page.doc.steps[3]).toEqual({ a: A.rampart, o: { late: true } });
    const rampart = opener(3);
    expect(rampart.late).toBe(true);
    expect(rampart.at).toBeCloseTo(opener(4).at - (job.byId.get(A.rampart).lock || page.result.cfg.lock), 6);
    expect(opener(2).at).toBeCloseTo(shadowAt, 6);
    expect(opener(2).late).toBeUndefined();
    expect(page.result.errors).toBe(0);
    expect(caret).toMatchObject({ late: true, bad: false });
    expect(caret.x).toBeCloseTo(toX(page.scale, rampart.at), 6);

    // Rampart dragged into the left half of the gap: in front of Living Shadow, both early, back to back
    page.stepDown({ event: press(5, 5), placed: rampart });
    move(at(0.25), 5);
    expect(page.drop).toMatchObject({ late: false, bad: false });
    release();
    expect(ids(page.doc).slice(1, 5)).toEqual([A.hardSlash, A.rampart, A.livingShadow, A.syphon]);
    expect(page.doc.steps[2]).toEqual({ a: A.rampart });
    expect(opener(2).late).toBeUndefined();
    expect(opener(3).late).toBeUndefined();
    expect(opener(3).at).toBeCloseTo(opener(2).end, 6);
    page.ngOnDestroy();
  });

  it("plays a drop again only when its target changes, not on every move of the pointer", async () => {
    const { page } = await opened();
    page.loadExample();
    let target: any = { part: "main", index: 4, intoLoop: false, x: 0, wantsLate: false };
    page.track = { dropAt: () => target, nudge: () => undefined, reveal: () => undefined } as any;
    const played = jest.spyOn(simulation, "simulate");
    try {
      page.barDown(press(10, 10), job.byId.get(A.rampart));
      move(60, 60);
      move(61, 60);
      move(64, 61);
      expect(played).toHaveBeenCalledTimes(1);
      // the right half of the same gap is another target
      target = { ...target, wantsLate: true };
      move(70, 60);
      move(72, 60);
      expect(played).toHaveBeenCalledTimes(2);
      // and back to the left half
      target = { ...target, wantsLate: false };
      move(60, 60);
      expect(played).toHaveBeenCalledTimes(3);
      // before the pull: no preview
      target = { part: "prepull", at: -1, x: 0 };
      move(5, 60);
      expect(played).toHaveBeenCalledTimes(3);
      window.dispatchEvent(new MouseEvent("pointercancel"));
      expect(page.drag).toBeNull();
    } finally {
      played.mockRestore();
    }
    page.ngOnDestroy();
  });

  it("answers the keyboard", async () => {
    const { page } = await opened();
    page.loadExample();
    const key = (k: string, extra: object = {}) => page.onKey({ key: k, target: document.body, preventDefault: () => undefined, ...extra } as unknown as KeyboardEvent);
    page.selected = { part: "main", index: 0 };
    key("ArrowRight");
    expect(page.selected.index).toBe(1);
    key("Delete");
    expect(page.doc.steps.length).toBe(19);
    key("z", { ctrlKey: true });
    expect(page.doc.steps.length).toBe(20);
    key("y", { ctrlKey: true });
    expect(page.doc.steps.length).toBe(19);
    const zoom = page.zoom;
    key("+");
    expect(page.zoom).toBeGreaterThan(zoom);
    key("-");
    expect(page.zoom).toBe(zoom);
    // typing in a field is left alone
    const input = document.createElement("input");
    page.selected = { part: "main", index: 0 };
    page.onKey({ key: "Delete", target: input, preventDefault: () => undefined } as unknown as KeyboardEvent);
    expect(page.doc.steps.length).toBe(19);
    key("Escape");
    expect(page.selected).toBeNull();
    page.ngOnDestroy();
  });

  it("keeps the zoom within its limits", async () => {
    const { page } = await opened();
    page.setZoom(1000);
    expect(page.canZoomIn).toBe(false);
    page.setZoom(1);
    expect(page.canZoomOut).toBe(false);
    expect(page.scale.pps).toBe(page.zoom);
    page.ngOnDestroy();
  });

  it("saves a rotation with its first change and opens on it next time", async () => {
    jest.useFakeTimers();
    const first = await opened();
    expect(first.data[ROTATIONS_KEY]).toBeUndefined();
    first.page.loadExample();
    first.page.rename({ target: { value: "  My opener " } } as unknown as Event);
    jest.advanceTimersByTime(500);
    const saved = (first.data[ROTATIONS_KEY] as any).items;
    expect(saved.length).toBe(1);
    expect(saved[0].name).toBe("My opener");
    expect(first.data[CURRENT_KEY]).toBe(first.page.id);

    const again = build();
    Object.assign(again.data, first.data);
    await again.page.ngOnInit();
    expect(again.page.doc.name).toBe("My opener");
    expect(again.page.doc.steps.length).toBe(20);
    expect(again.page.id).toBe(first.page.id);
    first.page.ngOnDestroy();
    again.page.ngOnDestroy();
  });

  it("saves at once when the page is left", async () => {
    const { page, data } = await opened();
    page.loadExample();
    page.ngOnDestroy();
    expect((data[ROTATIONS_KEY] as any).items.length).toBe(1);
  });

  it("makes a new rotation, a copy, and deletes after asking", async () => {
    const { page, data } = await opened();
    page.loadExample();
    page.duplicate();
    expect(page.library.items.length).toBe(2);
    expect(page.doc.name).toContain("rotation.saved.copyOf");
    const copy = page.library.items[0];
    page.deleteSaved(copy);
    expect(page.deleting).toBe(copy.id);
    expect(page.library.items.length).toBe(2);
    page.deleteSaved(copy);
    expect(page.library.items.length).toBe(1);
    // it was the open one: the page is empty again
    expect(page.isEmpty).toBe(true);
    await page.openSaved(page.library.items[0]);
    expect(page.doc.steps.length).toBe(20);
    await page.newRotation();
    expect(page.job.job).toBe("DRK");
    expect(page.isEmpty).toBe(true);
    expect(page.id).toBeNull();
    expect((data[ROTATIONS_KEY] as any).items.length).toBe(1);
    page.ngOnDestroy();
  });

  it("opens the rotation of a link, and keeps it only when asked or changed", async () => {
    const doc = { ...exampleOf(job), name: "Shared" };
    window.location.hash = `#r=${packRotation(doc, job)}`;
    const { page, data, notification } = build();
    await page.ngOnInit();
    expect(page.doc).toEqual(doc);
    expect(page.fromLink).toBe(true);
    expect(page.id).toBeNull();
    expect(data[ROTATIONS_KEY]).toBeUndefined();
    expect(page.link.endsWith(`/rotation#r=${packRotation(doc, job)}`)).toBe(true);
    page.keep();
    expect(page.fromLink).toBe(false);
    expect((data[ROTATIONS_KEY] as any).items[0].name).toBe("Shared");
    expect(notification.success).toHaveBeenCalled();
    page.ngOnDestroy();
  });

  it("opens on an empty rotation when the link cannot be read", async () => {
    window.location.hash = "#r=garbage";
    const { page } = build();
    await page.ngOnInit();
    expect(page.isEmpty).toBe(true);
    expect(page.failed).toBe(false);
    page.ngOnDestroy();
  });

  /** A library of two Dark Knight rotations, the newer one first, with the older one open last. */
  function twoSaved(data: Record<string, unknown>) {
    const newer = { id: "newer", name: "Newer", job: "DRK", modified: 2000, doc: { ...exampleOf(job), name: "Newer" } };
    const older = { id: "older", name: "Older", job: "DRK", modified: 1000, doc: { ...exampleOf(job), name: "Older" } };
    data[ROTATIONS_KEY] = { version: 1, items: [newer, older] };
    data[CURRENT_KEY] = "older";
  }

  it("starts a new rotation for the job the home page asks for, saves nothing, and takes the job out of the address", async () => {
    window.location.hash = "#job=WAR";
    const { page, data } = build();
    await page.ngOnInit();
    expect(page.job.job).toBe("WAR");
    expect(page.isEmpty).toBe(true);
    expect(page.id).toBeNull();
    expect(data[ROTATIONS_KEY]).toBeUndefined();
    expect(window.location.hash).toBe("");
    page.ngOnDestroy();
  });

  it("opens the saved rotation the home page asks for, and takes it out of the address", async () => {
    const made = build();
    twoSaved(made.data);
    made.data[CURRENT_KEY] = "newer";
    window.location.hash = "#open=older";
    await made.page.ngOnInit();
    expect(made.page.doc.name).toBe("Older");
    expect(made.page.id).toBe("older");
    expect(made.data[CURRENT_KEY]).toBe("older");
    expect(window.location.hash).toBe("");
    made.page.ngOnDestroy();
  });

  it("opens the rotation open last when the home page asks for one it does not have, or for a job it does not know", async () => {
    for (const hash of ["#open=nope", "#job=XYZ"]) {
      const made = build();
      twoSaved(made.data);
      window.location.hash = hash;
      await made.page.ngOnInit();
      expect(made.page.doc.name).toBe("Older");
      expect(made.page.id).toBe("older");
      expect(made.page.failed).toBe(false);
      expect(window.location.hash).toBe("");
      made.page.ngOnDestroy();
    }
  });

  it("opens a link before what the home page asks for, and leaves the link in the address", async () => {
    const doc = { ...exampleOf(job), name: "Shared" };
    const hash = `#r=${packRotation(doc, job)}&job=WAR`;
    window.location.hash = hash;
    const { page } = build();
    await page.ngOnInit();
    expect(page.doc).toEqual(doc);
    expect(page.fromLink).toBe(true);
    expect(window.location.hash).toBe(hash);
    page.ngOnDestroy();
  });

  describe("a published rotation", () => {
    const ID = "c".repeat(32);
    const published = (change: Partial<PublishedRotation> = {}) =>
      ({ id: ID, title: "Standard", owner: "Alice", job: "DRK", bookmarked: false, mine: false, ...change }) as PublishedRotation;
    /** The page opened at the link of a published rotation that the server answers with. */
    async function openedAt(answer: { rotation?: PublishedRotation; data?: string; error?: unknown } = {}, before?: (data: Record<string, unknown>) => void) {
      const made = build();
      before?.(made.data);
      const doc = { ...exampleOf(job), name: "Standard" };
      made.gallery.get.mockReturnValue(answer.error
        ? timer(0).pipe(mergeMap(() => throwError(() => answer.error)))
        : of({ rotation: answer.rotation || published(), data: answer.data ?? JSON.stringify(doc) }));
      window.location.hash = "#p=" + ID;
      await made.page.ngOnInit();
      return { ...made, doc };
    }

    beforeEach(() => {
      localStorage.clear();
      jest.spyOn(console, "error").mockImplementation(() => undefined);
    });
    afterEach(() => jest.restoreAllMocks());

    it("opens as it was published, saved nowhere, with its link left in the address", async () => {
      const { page, data, gallery, doc } = await openedAt();
      expect(gallery.get).toHaveBeenCalledWith(ID);
      expect(page.doc).toEqual(doc);
      expect(page.published.title).toBe("Standard");
      expect([page.fromLink, page.id, page.publishedId]).toEqual([true, null, null]);
      expect(data[ROTATIONS_KEY]).toBeUndefined();
      expect(window.location.hash).toBe("#p=" + ID);
      // it is none of the visitor's bookmarks
      expect(gallery.seen).not.toHaveBeenCalled();
      page.ngOnDestroy();
    });

    it("tells the server that a bookmarked one was opened", async () => {
      const { page, gallery } = await openedAt({ rotation: published({ bookmarked: true }) });
      expect(gallery.seen).toHaveBeenCalledWith(ID);
      page.ngOnDestroy();
    });

    it("takes only what a rotation can hold from what was published", async () => {
      const { page } = await openedAt({ data: JSON.stringify({ job: "DRK", name: "x".repeat(200), steps: [{ a: "evil" }, { a: A.hardSlash, more: 1 }], settings: 5 }) });
      expect(page.doc.steps).toEqual([{ a: A.hardSlash }]);
      expect(page.doc.name).toHaveLength(80);
      page.ngOnDestroy();
    });

    it("becomes the user's own when it is kept", async () => {
      const { page, data } = await openedAt();
      page.keep();
      expect([page.published, page.fromLink]).toEqual([null, false]);
      expect((data[ROTATIONS_KEY] as any).items).toHaveLength(1);
      // a rotation of their own: not the published one's
      expect((data[ROTATIONS_KEY] as any).items[0].published).toBeUndefined();
      expect(window.location.hash).toBe("");
      page.ngOnDestroy();
    });

    it("becomes the user's own with the first change", async () => {
      const { page, data } = await openedAt();
      jest.useFakeTimers();
      page.rename({ target: { value: "Mine" } } as unknown as Event);
      jest.advanceTimersByTime(500);
      expect(page.published).toBeNull();
      expect((data[ROTATIONS_KEY] as any).items[0].name).toBe("Mine");
      expect(window.location.hash).toBe("");
      page.ngOnDestroy();
    });

    it("leaves with its link when another rotation is opened", async () => {
      const { page } = await openedAt();
      await page.newRotation("WAR");
      expect([page.published, page.fromLink, window.location.hash]).toEqual([null, false, ""]);
      page.ngOnDestroy();
    });

    it("leaves the address alone when the page is left before a change was saved", async () => {
      const { page, data } = await openedAt();
      page.rename({ target: { value: "Mine" } } as unknown as Event);
      // the router has the next page in the address by now
      window.location.hash = "#next";
      page.ngOnDestroy();
      expect((data[ROTATIONS_KEY] as any).items[0].name).toBe("Mine");
      expect(window.location.hash).toBe("#next");
    });

    it.each([
      ["one that is gone", { error: { status: 404 } }, "rotation.published.gone"],
      ["one of a job the planner does not know", { rotation: published({ job: "XYZ" }) }, "rotation.published.unknown"],
      ["a text that is no JSON", { data: "{" }, "rotation.published.unknown"],
      ["a text that is no rotation", { data: "[]" }, "rotation.published.unknown"],
      ["a server that does not answer", { error: new Error("offline") }, "gallery.failed"],
    ])("says so of %s, and starts as without a link", async (_what, answer, notice) => {
      const { page, notification } = await openedAt(answer, twoSaved);
      expect(notification.warn).toHaveBeenCalledWith(notice);
      expect([page.published, page.fromLink, page.failed, page.doc.name]).toEqual([null, false, false, "Older"]);
      expect(window.location.hash).toBe("");
      page.ngOnDestroy();
    });

    it("comes after the rotation of a link, and before what the home page asks for", async () => {
      const doc = { ...exampleOf(job), name: "Shared" };
      const { page, gallery } = build();
      window.location.hash = `#r=${packRotation(doc, job)}&p=${ID}`;
      await page.ngOnInit();
      expect(page.doc.name).toBe("Shared");
      expect(page.published).toBeNull();
      expect(gallery.get).not.toHaveBeenCalled();
      page.ngOnDestroy();

      const other = build();
      other.gallery.get.mockReturnValue(of({ rotation: published(), data: JSON.stringify(doc) }));
      window.location.hash = `#p=${ID}&job=WAR`;
      await other.page.ngOnInit();
      expect([other.page.job.job, other.page.published.id]).toEqual(["DRK", ID]);
      other.page.ngOnDestroy();
    });

    it("has a bar of its own over the numbers, in place of the note of a link", () => {
      const template: string = require("fs").readFileSync(require("path").join(__dirname, "rotation.component.html"), "utf8");
      expect(template).toContain("@if (fromLink && !published)");
      const toolbar = template.slice(0, template.indexOf("</toolbar>"));
      expect(toolbar).not.toContain("published-rotation-bar");
      expect(template.indexOf("<published-rotation-bar")).toBeLessThan(template.indexOf('class="rp-summary"'));
      expect(template).toContain('routerLink="/rotations"');
    });

    describe("made with Share → Publish", () => {
      const dialogData = (dialogs: { openPublishRotation: jest.Mock }) => dialogs.openPublishRotation.mock.calls.at(-1)[0] as PublishRotationData;

      it("saves a rotation that is not saved yet, opens the dialog, and marks it", async () => {
        const { page, dialogs, data } = await opened();
        await page.publish();
        // nothing after the pull yet
        expect(dialogs.openPublishRotation).not.toHaveBeenCalled();

        page.loadExample();
        page.shareOpenChange(true);
        dialogs.openPublishRotation.mockImplementation(async (d: PublishRotationData) => d.mark(ID));
        await page.publish();
        expect(page.open.share).toBe(false);
        expect(dialogs.confirm).not.toHaveBeenCalled();
        expect(dialogData(dialogs)).toMatchObject({ job: page.job, doc: page.doc, result: page.result, errors: 0, published: null });
        expect(page.id).not.toBeNull();
        expect(page.publishedId).toBe(ID);
        expect((data[ROTATIONS_KEY] as any).items[0].published).toBe(ID);

        // the next time it opens on it, and a change keeps the mark
        page.rename({ target: { value: "Renamed" } } as unknown as Event);
        dialogs.openPublishRotation.mockImplementation(async (d: PublishRotationData) => d.mark(null));
        await page.publish();
        expect(dialogData(dialogs)).toMatchObject({ published: ID, doc: { name: "Renamed" } });
        expect(page.publishedId).toBeNull();
        expect("published" in (data[ROTATIONS_KEY] as any).items[0]).toBe(false);
        page.ngOnDestroy();
      });

      it("counts the abilities that cannot be used where they are", async () => {
        const { page, dialogs } = await opened();
        page.loadExample();
        page.onSettings({ fight: 60 });
        // Scarlet Delirium without Delirium
        page.barDown(press(), job.byId.get(A.scarlet));
        release();
        expect(page.errorCount).toBeGreaterThan(0);
        await page.publish();
        expect(dialogData(dialogs).errors).toBe(page.errorCount);
        page.ngOnDestroy();
      });

      it("makes a copy of a published rotation without the mark, and neither link nor file has it", async () => {
        const { page, dialogs } = await opened();
        page.loadExample();
        dialogs.openPublishRotation.mockImplementation(async (d: PublishRotationData) => d.mark(ID));
        await page.publish();
        expect(JSON.stringify(page.doc)).not.toContain(ID);
        expect(page.link).not.toContain(ID);
        page.duplicate();
        expect(page.publishedId).toBeNull();
        expect(page.library.items.map((i) => i.published)).toEqual([undefined, ID]);
        page.ngOnDestroy();
      });

      it("asks first for a rotation from a private report, once, and apart from its link", async () => {
        Object.defineProperty(navigator, "clipboard", { value: { writeText: jest.fn().mockResolvedValue(undefined) }, configurable: true });
        const made = build();
        made.data[ROTATIONS_KEY] = { version: 1, items: [{ id: "own", name: "", job: "DRK", modified: 1, doc: { ...exampleOf(job), fromPrivateReport: true } }] };
        const { page, dialogs } = made;
        await page.ngOnInit();
        // the user agreed to send the link: not to show it to everyone
        dialogs.confirm.mockResolvedValue(true);
        await page.share();
        expect(dialogs.confirm).toHaveBeenCalledTimes(1);

        dialogs.confirm.mockResolvedValue(false);
        await page.publish();
        expect(dialogs.confirm).toHaveBeenLastCalledWith(
          "rotation.privateReport.publishTitle", "rotation.privateReport.publishText", "rotation.privateReport.publishOk");
        expect(dialogs.openPublishRotation).not.toHaveBeenCalled();

        dialogs.confirm.mockResolvedValue(true);
        await page.publish();
        await page.publish();
        expect(dialogs.confirm).toHaveBeenCalledTimes(3);
        expect(dialogs.openPublishRotation).toHaveBeenCalledTimes(2);
        page.ngOnDestroy();
      });
    });
  });

  it("changes settings as steps that can be undone", async () => {
    const { page } = await opened();
    page.loadExample();
    const before = page.result.total.dps;
    page.onSettings({ party: [{ buff: "SCH.chain", first: 7 }] });
    expect(page.result.total.dps).toBeGreaterThan(before);
    expect(page.buffName("SCH.chain")).toEqual({ name: { en: "Chain Stratagem", de: "Kettenstrategem" }, icon: partyStatusIcon(partyBuff("SCH.chain").status) });
    // every buff of the catalogue has the icon of its status, not its ability's
    PARTY_BUFFS.forEach((b) => expect(page.buffName(b.key).icon, b.key).toMatch(/^\/assets\/images\/statuses\//));
    expect(page.buffName("AST.balance").name.en).toBe("The Balance");
    expect(page.buffName("DRG.litany").name.en).toBe("Battle Litany");
    page.undo();
    expect(page.result.total.dps).toBeCloseTo(before, 6);
    page.ngOnDestroy();
  });

  it("takes what the track changes about the party's buffs", async () => {
    const { page } = await opened();
    page.loadExample();
    const before = page.result.total.dps;
    page.onBuffChanged({ buff: "AST.divination", first: 7 });
    expect(page.doc.settings.party).toEqual([{ buff: "AST.divination", first: 7 }]);
    expect(page.result.total.dps).toBeGreaterThan(before);
    page.onBuffChanged({ buff: "custom:1", first: 0, custom: { name: "Mine", duration: 20, every: 0, damage: 0.1, critical: 0, directHit: 0 } });
    expect(page.buffName("custom:1")).toEqual({ name: { en: "Mine", de: "Mine", fr: "Mine", ja: "Mine", cn: "Mine" }, icon: undefined });
    page.onBuffMoved({ key: "AST.divination", index: 0, seconds: 3 });
    expect(page.doc.settings.party[0].first).toBe(10);
    page.onBuffRemoved("AST.divination");
    expect(page.doc.settings.party.map((b) => b.buff)).toEqual(["custom:1"]);
    page.undo();
    expect(page.doc.settings.party.length).toBe(2);
    page.ngOnDestroy();
  });

  it("fills the loop and improves, each as one step to undo", async () => {
    jest.useFakeTimers();
    const { page, notification } = await opened();
    page.loadExample();
    page.onSettings({ fight: 300 });
    page.setFillPart("loop");
    expect(page.fillLength).toBe(120);
    page.runFill();
    expect(page.working).toBe("fill");
    jest.advanceTimersByTime(50);
    expect(page.working).toBeNull();
    expect(page.hasLoop).toBe(true);
    expect(page.result.errors).toBe(0);
    expect(notification.success).toHaveBeenCalled();
    const filled = page.doc.steps.length;
    page.undo();
    expect(page.doc.steps.length).toBe(20);
    page.redo();
    expect(page.doc.steps.length).toBe(filled);

    // take a damage ability out: Improve puts one back
    const index = page.doc.steps.findIndex((s) => s.a === A.carve);
    page.selected = { part: "main", index };
    page.removeSelected();
    page.runImprove();
    expect(page.working).toBe("improve");
    for (let i = 0; i < 4000 && page.working; i++) {
      jest.advanceTimersByTime(1);
    }
    expect(page.working).toBeNull();
    expect(page.improved.changes.length).toBeGreaterThan(0);
    expect(page.improved.gain).toBeGreaterThan(0);
    expect(page.changeText(page.improved.changes[0])).toContain("rotation.optimize.");
    page.ngOnDestroy();
  }, 60000);

  it("says so when there is nothing to fill", async () => {
    jest.useFakeTimers();
    const { page, notification } = await opened();
    page.loadExample();
    page.fillPart = "opener";
    page.fillLength = 10;
    page.runFill();
    jest.advanceTimersByTime(50);
    expect(notification.info).toHaveBeenCalled();
    expect(page.doc.steps.length).toBe(20);
    page.ngOnDestroy();
  });

  it("clears a part", async () => {
    const { page } = await opened();
    page.loadExample();
    page.clear("all");
    expect(page.isEmpty).toBe(true);
    page.undo();
    expect(page.doc.steps.length).toBe(20);
    page.ngOnDestroy();
  });

  it("switches a View option and remembers it", async () => {
    const { page, data } = await opened();
    page.toggleView("gauges");
    expect(page.view.gauges).toBe(false);
    expect((data[VIEW_KEY] as any).gauges).toBe(false);
    const next = build();
    Object.assign(next.data, data);
    await next.page.ngOnInit();
    expect(next.page.view.gauges).toBe(false);
    page.ngOnDestroy();
    next.page.ngOnDestroy();
  });

  it("lists the status icons after the party buffs, on at first, and switches them off for good", async () => {
    const { page, data } = await opened();
    const keys = page.viewOptions.map((o) => o.key);
    expect(keys[keys.indexOf("party") + 1]).toBe("statusIcons");
    expect(page.view.statusIcons).toBe(true);
    page.toggleView("statusIcons");
    const next = build();
    Object.assign(next.data, data);
    await next.page.ngOnInit();
    expect(next.page.view.statusIcons).toBe(false);
    page.ngOnDestroy();
    next.page.ngOnDestroy();
  });

  it("ends the track where the loop starts again when its repeats are hidden, and keeps the numbers of the whole fight", async () => {
    const { page } = await opened();
    // a combo of three weaponskills, looped from the first
    for (const id of [A.hardSlash, A.syphon, A.souleater]) {
      page.barDown(press(), job.byId.get(id));
      release();
    }
    page.selected = { part: "main", index: 0 };
    page.toggleLoopHere();
    page.onSettings({ fight: 60 });
    const { result } = page;
    expect(result.loop.passes).toBeGreaterThan(1);
    const whole = page.scale;
    const second = result.placed.find((p) => p.pass === 1).at;
    page.toggleView("repeats");
    // the same simulation, a shorter track
    expect(page.result).toBe(result);
    expect(page.scale.span).toBeCloseTo(page.scale.before + Math.max(second, 10) + 6, 6);
    expect(page.scale.width).toBeLessThan(whole.width);
    expect(page.result.total).toEqual(result.total);
    page.toggleView("repeats");
    expect(page.scale).toEqual(whole);
    // other options leave the scale as it is
    const kept = page.scale;
    page.toggleView("gauges");
    expect(page.scale).toBe(kept);
    page.ngOnDestroy();
  });

  it("follows the language of the site", async () => {
    const { page, changed } = await opened();
    page.loadExample();
    expect(page.name(job.byId.get(A.hardSlash).name)).toBe("Hard Slash");
    changed.next("de");
    expect(page.lang).toBe("de");
    expect(page.name(job.byId.get(A.hardSlash).name)).toBe("Harter Schlitzer");
    changed.next("jp");
    expect(page.lang).toBe("ja");
    expect(page.format(12345.6)).toBe("12,346");
    page.ngOnDestroy();
  });

  it("describes an ability of the bar from the job's data", async () => {
    const { page } = await opened();
    const tip = (id: number) => {
      page.showTip({ currentTarget: { getBoundingClientRect: () => ({ left: 10, top: 500 }) } } as unknown as PointerEvent, job.byId.get(id));
      return page.tip.lines.join(" | ");
    };
    expect(tip(A.souleater)).toContain('rotation.tip.comboPotency {"potency":260,"combo":480,"from":"Syphon Strike"}');
    expect(tip(A.souleater)).toContain('rotation.tip.gain {"amount":"20","name":"Blood Gauge"}');
    expect(tip(A.bloodspiller)).toContain('rotation.tip.cost {"amount":"50","name":"Blood Gauge"}');
    expect(tip(A.shadowbringer)).toContain('rotation.tip.charges {"seconds":60,"charges":2}');
    expect(tip(A.shadowbringer)).toContain('rotation.tip.needs {"name":"Darkside"}');
    expect(tip(A.saltedEarth)).toContain('rotation.tip.dot {"potency":50,"seconds":15}');
    expect(tip(A.livingShadow)).toContain('rotation.tip.hits {"potency":2450,"count":5}');
    expect(tip(POTION)).toContain("Gemdraught of Strength");
    // a status the model keeps hidden is not named: not as needed, nor as granted
    const darkside = job.statuses.find((s) => s.id === "darkside");
    darkside.hidden = true;
    try {
      expect(tip(A.shadowbringer)).not.toContain("Darkside");
      expect(tip(A.edge)).not.toContain("Darkside");
    } finally {
      delete darkside.hidden;
    }
    expect(tip(A.edge)).toContain('rotation.tip.grants {"name":"Darkside"}');
    page.ngOnDestroy();
  });

  it("describes what the melee jobs add: sides, gauges an ability can do without, sets of gauges, ninjutsu", async () => {
    const { page } = await opened();
    const tip = async (name: string, id: number) => {
      await page.newRotation(name);
      page.showTip({ currentTarget: { getBoundingClientRect: () => ({ left: 10, top: 500 }) } } as unknown as PointerEvent, page.job.byId.get(id));
      return page.tip.lines.join(" | ");
    };
    // Dragoon: Chaotic Spring from the rear, Drakesbane only after its combo
    expect(await tip("DRG", 25772)).toContain('rotation.tip.rear {"potency":340}');
    expect(await tip("DRG", 36952)).toContain('rotation.tip.after {"name":"Fang and Claw"}');
    // Samurai: Midare Setsugekka takes the three Sen and is a critical hit, not a direct one
    const midare = await tip("SAM", 7487);
    expect(midare).toContain('rotation.tip.spend {"count":3,"name":"Setsu, Getsu, Ka"}');
    expect(midare).toContain("rotation.tip.sureCritical");
    expect(midare).not.toContain("rotation.tip.sure |");
    // Monk: Leaping Opo with its Fury and in its forms; Twin Snakes in one of three; Perfect Balance and the Beast Chakra
    const opo = await tip("MNK", 36945);
    expect(opo).toContain('rotation.tip.bonus {"potency":200,"amount":"1","name":"Opo-opo\'s Fury"}');
    expect(opo).toContain('rotation.tip.variantCritical {"name":"Opo-opo Form, Formless Fist, Perfect Balance"}');
    expect(opo).not.toContain("rotation.tip.gain");
    expect(await tip("MNK", 61)).toContain('rotation.tip.needsAny {"name":"Raptor Form, Formless Fist, Perfect Balance"}');
    expect(await tip("MNK", 69)).toContain('rotation.tip.gaugeEmpty {"name":"Beast Chakra"}');
    expect(await tip("MNK", 36948)).toContain('rotation.tip.gaugeFull {"name":"Lunar Nadi, Solar Nadi"}');
    expect(await tip("MNK", 16476)).toContain('rotation.tip.bonusEach {"potency":80,"amount":"1","name":"Chakra"}');
    // Ninja: Raiton with its mudras, on their charges, and stronger under Kassatsu
    const raiton = await tip("NIN", 2267);
    expect(raiton).toContain('rotation.tip.takes {"seconds":2.5}');
    expect(raiton).toContain('rotation.tip.charges {"seconds":20,"charges":2}');
    expect(raiton).toContain('rotation.tip.variantDamage {"percent":30,"name":"Kassatsu"}');
    // Viper: a Coil only after Vicewinder
    expect(await tip("VPR", 34621)).toContain('rotation.tip.after {"name":"Vicewinder"}');
    expect(await tip("VPR", 34621)).toContain('rotation.tip.takes {"seconds":3}');
    page.ngOnDestroy();
  });

  it("lists the openers of a job that has several, and starts from the one picked", async () => {
    const { page } = await opened();
    expect(page.openers.length).toBe(1);
    await page.newRotation("MNK");
    expect(page.openers.map((o) => o.name)).toEqual(["Double Lunar, buffs at 5 s", "Double Lunar, buffs at 7 s", "Solar Lunar, buffs at 5 s", "Solar Lunar, buffs at 7 s"]);
    page.open.openers = true;
    page.loadExample(2);
    expect(page.open.openers).toBe(false);
    expect(ids(page.doc)).toEqual(page.job.def.openers[2].steps);
    expect(page.doc.prepull).toEqual([{ a: 4262, at: -5 }]);
    expect(page.result.errors).toBe(0);
    // one step to undo; an opener that is not there changes nothing
    page.undo();
    expect(page.isEmpty).toBe(true);
    page.loadExample(9);
    expect(page.isEmpty).toBe(true);
    // a Dragoon gives Battle Litany itself: the party's is not on offer for it
    expect(page.buffJobs.map((j) => j.job)).toEqual(["DRK", "SCH", "WAR"].filter((j) => j === "SCH"));
    page.ngOnDestroy();
  });

  describe("a rotation from FFLogs", () => {
    /**
     * The example with each step after the first held to the time it plays at, and every step the
     * log's, as an import gives it.
     */
    function imported(extra: Partial<RotationDoc> = {}) {
      const doc = exampleOf(job);
      const placed = simulate(job, doc).placed;
      const steps = doc.steps.map((step, i) => {
        const at = placed.find((p) => p.pass === 0 && p.part !== "prepull" && p.index === i)?.at ?? 0;
        return i > 0 && at > 0 ? { ...step, t: Math.round(at * 100) / 100, log: true as const } : { ...step, log: true as const };
      });
      const prepull = doc.prepull.map((s) => ({ ...s, log: true as const }));
      return {
        doc: { ...doc, name: "Test Boss · Kill · 2026-12-14", prepull, steps, ...extra },
        steps: doc.prepull.length + steps.length,
        skipped: [{ id: 3, name: "Sprint", count: 3 }],
        buffs: [{ key: "SCH.chain", uses: 2, early: 0 }],
        statsFromLog: false,
        speedEstimated: true,
        potionEstimated: false,
        privateReport: !!extra.fromPrivateReport,
      };
    }

    beforeEach(() => localStorage.clear());

    it("opens as a new saved rotation, after the one in work is saved, and says what came in", async () => {
      const { page, dialogs, notification } = await opened();
      page.loadExample();
      const result = imported();
      dialogs.openRotationImport.mockResolvedValue({ result });

      await page.importFromFFLogs();

      expect(page.doc.steps).toEqual(result.doc.steps);
      expect(page.doc.name).toBe(result.doc.name);
      expect(page.id).not.toBeNull();
      // the example in work was saved first, as a rotation of its own
      expect(page.library.items.length).toBe(2);
      const other = page.library.items.find((i) => i.id !== page.id);
      expect(other.doc.steps).toEqual(exampleOf(job).steps);
      expect(page.canUndo).toBe(false);
      expect(notification.info).toHaveBeenCalledTimes(1);
      const [note, time] = notification.info.mock.calls[0];
      expect(note.split(" · ")).toEqual([
        `rotation.import.note.steps {"count":${result.steps}}`,
        'rotation.import.note.skipped {"count":3,"list":"Sprint ×3"}',
        'rotation.import.note.buffs {"list":"Chain Stratagem"}',
        "rotation.import.note.speed",
      ]);
      expect(time).toBeGreaterThan(2000);
      page.ngOnDestroy();
    });

    it("changes nothing when the dialog is closed", async () => {
      const { page, dialogs, notification } = await opened();
      page.loadExample();
      const doc = page.doc;
      dialogs.openRotationImport.mockResolvedValue(undefined);

      await page.importFromFFLogs();

      expect(page.doc).toBe(doc);
      expect(notification.info).not.toHaveBeenCalled();
      page.ngOnDestroy();
    });

    it("shows a step's hold, and releases it or all of them, each one step to undo", async () => {
      const { page, dialogs } = await opened();
      dialogs.openRotationImport.mockResolvedValue({ result: imported() });
      await page.importFromFFLogs();
      const held = page.doc.steps.filter((s) => s.t !== undefined).length;
      expect(page.hasHolds).toBe(true);
      expect(page.heldSteps.size).toBe(held);

      page.selected = { part: "main", index: 0 };
      expect(page.selectedHold).toBeNull();
      page.selected = { part: "main", index: 3 };
      const t = page.doc.steps[3].t;
      expect(page.selectedHold).toBe(clockTenths(t));

      page.releaseSelectedHold();
      expect(page.doc.steps[3].t).toBeUndefined();
      expect(page.selectedHold).toBeNull();
      expect(page.heldSteps.size).toBe(held - 1);
      page.undo();
      expect(page.doc.steps[3].t).toBe(t);

      page.releaseAllHolds();
      expect(page.hasHolds).toBe(false);
      expect(page.heldSteps.size).toBe(0);
      // without holds the order alone is played: what the example plays as it is
      expect(page.result.total.dps).toBeCloseTo(simulate(job, exampleOf(job)).total.dps, 6);
      page.undo();
      expect(page.hasHolds).toBe(true);
      page.ngOnDestroy();
    });

    it("plays an import with no warning, tells what the planner would say of a step, and warns again once the holds are released", async () => {
      const { page, dialogs } = await opened();
      // Bloodspiller with no Blood, Carve and Spit again 2.5 s later, Souleater out of its combo
      const steps = [
        { a: A.hardSlash, log: true as const }, { a: A.bloodspiller, t: 2.5, log: true as const }, { a: A.carve, t: 3.1, log: true as const },
        { a: A.hardSlash, t: 5, log: true as const }, { a: A.carve, t: 5.6, log: true as const }, { a: A.souleater, t: 7.5, log: true as const },
      ];
      dialogs.openRotationImport.mockResolvedValue({ result: imported({ prepull: [], steps, loopStart: steps.length }) });
      await page.importFromFFLogs();
      expect(page.result.errors).toBe(0);
      expect(page.warnings).toEqual([]);

      page.selected = { part: "main", index: 1 };
      expect(page.selectedWarnings).toEqual([]);
      expect(page.selectedOverruled.startsWith("rotation.picked.overruled ")).toBe(true);
      expect(page.selectedOverruled).toContain("rotation.warning.needsResource");
      page.selected = { part: "main", index: 0 };
      expect(page.selectedOverruled).toBeNull();

      page.releaseAllHolds();
      expect(page.result.errors).toBe(2);
      expect(page.warnings.map((w) => w.key)).toEqual(
        expect.arrayContaining(["rotation.warning.needsResource", "rotation.warning.notReady", "rotation.warning.combo", "rotation.warning.down"])
      );
      page.undo();
      expect(page.warnings).toEqual([]);
      page.ngOnDestroy();
    });

    it("asks once before the link of a rotation from a private report is copied", async () => {
      const writeText = jest.fn().mockResolvedValue(undefined);
      Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
      const { page, dialogs } = await opened();
      page.loadExample();
      await page.share();
      expect(dialogs.confirm).not.toHaveBeenCalled();
      expect(writeText).toHaveBeenCalledTimes(1);

      dialogs.openRotationImport.mockResolvedValue({ result: imported({ fromPrivateReport: true }) });
      await page.importFromFFLogs();
      expect(page.doc.fromPrivateReport).toBe(true);
      expect(page.link).not.toContain("fromPrivateReport");

      dialogs.confirm.mockResolvedValue(false);
      await page.share();
      expect(dialogs.confirm).toHaveBeenCalledWith(
        "rotation.privateReport.shareTitle", "rotation.privateReport.shareText", "rotation.privateReport.shareOk");
      expect(writeText).toHaveBeenCalledTimes(1);

      dialogs.confirm.mockResolvedValue(true);
      await page.share();
      await page.share();
      expect(dialogs.confirm).toHaveBeenCalledTimes(2);
      expect(writeText).toHaveBeenCalledTimes(3);
      page.ngOnDestroy();
    });

    it("asks the same before an opener image of a rotation from a private report, once for the image and the link", async () => {
      const writeText = jest.fn().mockResolvedValue(undefined);
      Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
      const { page, dialogs } = await opened();
      dialogs.openRotationImport.mockResolvedValue({ result: imported({ fromPrivateReport: true }) });
      await page.importFromFFLogs();

      page.open.share = true;
      dialogs.confirm.mockResolvedValue(false);
      await page.openerImage();
      expect(page.open.share).toBe(false);
      expect(dialogs.confirm).toHaveBeenCalledWith(
        "rotation.privateReport.shareTitle", "rotation.privateReport.shareText", "rotation.privateReport.shareOk");
      expect(dialogs.openRotationImage).not.toHaveBeenCalled();

      dialogs.confirm.mockResolvedValue(true);
      await page.openerImage();
      expect(dialogs.openRotationImage).toHaveBeenCalledTimes(1);
      // agreed for this rotation: neither the link nor the image asks again
      await page.share();
      await page.openerImage();
      expect(dialogs.confirm).toHaveBeenCalledTimes(2);
      expect(writeText).toHaveBeenCalledTimes(1);
      expect(dialogs.openRotationImage).toHaveBeenCalledTimes(2);
      page.ngOnDestroy();
    });
  });

  describe("Share", () => {
    const html = (): string => require("fs").readFileSync(require("path").join(__dirname, "rotation.component.html"), "utf8");

    it("is a panel of three rows, Copy link, Opener image and Publish, behind the same button", () => {
      const template = html();
      const panel = template.slice(template.indexOf("<ng-template #sharePanel>"), template.indexOf("</ng-template>", template.indexOf("<ng-template #sharePanel>")));
      expect(template).toContain('[nzPopoverContent]="sharePanel"');
      expect(panel.match(/class="rp-share-row"/g).length).toBe(3);
      expect(panel).toContain('(click)="share()"');
      expect(panel).toContain('(click)="openerImage()" [disabled]="!canMakeImage"');
      expect(panel).toContain("rotation.share.copyLink");
      expect(panel).toContain("rotation.share.image");
      expect(panel).toContain('(click)="publish()" [disabled]="!canMakeImage"');
      expect(panel).toContain("rotation.share.publish");
    });

    it("copies the link and closes the panel; when the clipboard fails, it stays open with the link to copy", async () => {
      const writeText = jest.fn().mockResolvedValue(undefined);
      Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
      const { page, notification } = await opened();
      page.loadExample();
      page.shareOpenChange(true);
      await page.share();
      expect(writeText).toHaveBeenCalledWith(page.link);
      expect(notification.success).toHaveBeenCalledWith("rotation.share.copied");
      expect(page.open.share).toBe(false);
      expect(page.shareFailed).toBe(false);

      writeText.mockRejectedValue(new Error("denied"));
      page.shareOpenChange(true);
      await page.share();
      expect(notification.warn).toHaveBeenCalledWith("rotation.share.failed");
      expect(page.open.share).toBe(true);
      expect(page.shareFailed).toBe(true);
      // closed, the link goes with it
      page.shareOpenChange(false);
      expect(page.shareFailed).toBe(false);
      page.ngOnDestroy();
    });

    it("opens the opener image of the rotation as it is played, and not for an empty rotation", async () => {
      const { page, dialogs } = await opened();
      expect(page.canMakeImage).toBe(false);
      await page.openerImage();
      expect(dialogs.openRotationImage).not.toHaveBeenCalled();

      page.loadExample();
      expect(page.canMakeImage).toBe(true);
      page.shareOpenChange(true);
      await page.openerImage();
      expect(page.open.share).toBe(false);
      expect(dialogs.confirm).not.toHaveBeenCalled();
      expect(dialogs.openRotationImage).toHaveBeenCalledWith({
        job: page.job, doc: page.doc, result: page.result, lang: "en", jobIcon: "drk.png", jobName: "DRK",
      });
      page.ngOnDestroy();
    });

    it("cannot make an image of a rotation with nothing but what is before the pull", async () => {
      const { page } = await opened();
      page.loadExample();
      page.clear("opener");
      expect(page.doc.prepull.length).toBe(3);
      expect(page.isEmpty).toBe(false);
      expect(page.canMakeImage).toBe(false);
      page.ngOnDestroy();
    });
  });

});
