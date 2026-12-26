import { SimpleChange } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { provideTranslateService } from "@ngx-translate/core";
import { loadRotationJob } from "../../../core/Rotation/jobs";
import { LATE_WEAVE, POTION, RotationDoc, RotationJob } from "../../../core/Rotation/model";
import { simulate } from "../../../core/Rotation/simulate";
import { partyBuff } from "../../../core/Rotation/partyBuffs";
import { partyStatusIcon } from "../../../core/Rotation/statusIcons";
import { DRK as A, exampleOf, rotationOf } from "../../../core/Rotation/testing";
import { clock, DEFAULT_VIEW, makeScale, RotationView, toX } from "../rotation.view";
import { noteKey, RotationTrackComponent } from "./track.component";

describe("RotationTrackComponent", () => {
  let job: RotationJob;
  beforeAll(async () => {
    job = await loadRotationJob("DRK");
  });

  /** The track drawn for a rotation, in a window where the plot starts at x 132 and the track is 800 by 300. */
  function draw(doc: RotationDoc, view: RotationView = DEFAULT_VIEW) {
    const track = new RotationTrackComponent();
    track.job = job;
    track.result = simulate(job, doc);
    track.scale = makeScale(44, Math.min(0, ...doc.prepull.map((s) => s.at)), track.result.end, 0.65);
    track.view = view;
    track.buffs = doc.settings.party;
    track.buffName = (key) => ({ name: { en: key, de: key, fr: key, ja: key, cn: key } });
    const host = { scrollLeft: 0, scrollTop: 0, clientWidth: 800, clientHeight: 300, getBoundingClientRect: () => ({ left: 0, right: 800, top: 100, bottom: 400, width: 800, height: 300 }) };
    track.scroller = { nativeElement: host } as any;
    track.plot = { nativeElement: { getBoundingClientRect: () => ({ left: 132 - host.scrollLeft }) } } as any;
    track.ngOnChanges({ result: new SimpleChange(null, track.result, true) });
    return { track, host };
  }

  it("draws the steps, the lanes and the charts of a rotation", () => {
    const { track } = draw(exampleOf(job));
    expect(track.boxes.length).toBe(23);
    expect(track.statuses.length).toBe(7);
    expect(track.gauges.length).toBe(2);
    expect(track.bars.length).toBe(9);
    expect(track.party).toEqual([]);
    expect(track.loopX).toBeNull();
    expect(track.pullX).toBe(toX(track.scale, 0));
    expect(track.average).toBeGreaterThan(0);
    expect(track.average).toBeLessThanOrEqual(1);
    expect(track.showNames).toBe(true);
  });

  describe("the pins of held steps", () => {
    /** The DRK example with every step after the first held to the time it plays at. */
    function held(): RotationDoc {
      const doc = exampleOf(job);
      const result = simulate(job, doc);
      return {
        ...doc,
        steps: doc.steps.map((step, i) => {
          const at = result.placed.find((p) => p.pass === 0 && p.part !== "prepull" && p.index === i)?.at ?? 0;
          return i > 0 && at > 0 ? { ...step, t: at } : step;
        }),
      };
    }

    function drawHeld(doc: RotationDoc, view: RotationView) {
      const { track } = draw(doc, view);
      track.held = new Set(doc.steps.flatMap((s, i) => (s.t !== undefined ? [i] : [])));
      track.ngOnChanges({ held: new SimpleChange(null, track.held, false) });
      return track;
    }

    it("are off at first, and the track draws what it drew without them", () => {
      const doc = held();
      const plain = draw(exampleOf(job)).track;
      const track = drawHeld(doc, DEFAULT_VIEW);

      expect(DEFAULT_VIEW.holds).toBe(false);
      expect(track.pinned.size).toBe(0);
      expect(track.boxes.map((b) => [b.id, b.x, b.lane, b.stack])).toEqual(plain.boxes.map((b) => [b.id, b.x, b.lane, b.stack]));
      expect([track.statuses.length, track.gauges.length, track.bars.length]).toEqual([plain.statuses.length, plain.gauges.length, plain.bars.length]);
    });

    it("pin each held step of the first pass when the View option is on", () => {
      const doc = held();
      const track = drawHeld(doc, { ...DEFAULT_VIEW, holds: true });
      const count = doc.steps.filter((s) => s.t !== undefined).length;

      expect(count).toBeGreaterThan(5);
      expect(track.pinned.size).toBe(count);
      for (const box of track.boxes.filter((b) => track.pinned.has(b.id))) {
        expect(box.placed.pass).toBe(0);
        expect(box.placed.part).not.toBe("prepull");
        expect(doc.steps[box.placed.index].t).toBeDefined();
      }
    });
  });

  describe("the notes on abilities", () => {
    afterEach(() => TestBed.resetTestingModule());

    /** A loop with a note in it, one before the pull and one on an ability that cannot be used. */
    function render(view: RotationView, withNotes = true) {
      const doc: RotationDoc = { ...rotationOf(job, [A.hardSlash, A.edge, A.syphon, A.souleater, A.bloodspiller], 0), prepull: [{ a: A.tbn, at: -3 }] };
      doc.settings.fight = 30;
      const result = simulate(job, doc);
      TestBed.configureTestingModule({ imports: [RotationTrackComponent], providers: [provideTranslateService()] });
      const fixture = TestBed.createComponent(RotationTrackComponent);
      const notes = new Map([[noteKey("main", 1), "<b>weave</b> it"], [noteKey("prepull", 0), "early"]]);
      const inputs = { job, result, view, scale: makeScale(44, -3, result.end, 0.65), ...(withNotes ? { notes } : {}) };
      Object.entries(inputs).forEach(([key, value]) => fixture.componentRef.setInput(key, value));
      fixture.detectChanges();
      const root: HTMLElement = fixture.nativeElement;
      const point = (selector: string) => {
        root.querySelector(selector).dispatchEvent(new MouseEvent("pointerenter"));
        fixture.detectChanges();
        return root.querySelector(".rt-card");
      };
      return { fixture, root, point, result };
    }

    it("mark each such ability once, in the first pass, and stand on the card under the pointer as text", () => {
      expect(DEFAULT_VIEW.notes).toBe(true);
      const { fixture, root, point, result } = render(DEFAULT_VIEW);
      expect(result.placed.filter((p) => p.part === "loop" && p.index === 1).length).toBeGreaterThan(1);
      const marked = [...root.querySelectorAll(".rt-step")].filter((s) => s.querySelector(".rt-noted"));
      expect(marked.map((s) => [s.getAttribute("aria-label"), s.getAttribute("aria-description")])).toEqual([
        ["The Blackest Night", "early"], ["Edge of Shadow", "<b>weave</b> it"],
      ]);
      marked[1].id = "noted";
      expect(point("#noted").querySelector(".rt-card-author").textContent).toBe("<b>weave</b> it");
      // a repeat says nothing of it
      const repeat = fixture.componentInstance.boxes.find((b) => b.placed.pass === 1 && b.placed.index === 1);
      fixture.componentInstance.overStep({ clientX: 0, clientY: 0 } as PointerEvent, repeat);
      expect(fixture.componentInstance.hover.authorNote).toBeUndefined();
    });

    it("draw nothing with the View option off: the track is what it is without notes", () => {
      const off = render({ ...DEFAULT_VIEW, notes: false });
      const drawn = off.root.innerHTML;
      const card = off.point(".rt-step").outerHTML;
      expect(drawn).not.toContain("rt-noted");
      TestBed.resetTestingModule();
      const without = render(DEFAULT_VIEW, false);
      expect(without.root.innerHTML).toBe(drawn);
      expect(without.point(".rt-step").outerHTML).toBe(card);
    });
  });

  it("draws nothing that is switched off", () => {
    const off: RotationView = { names: false, statuses: false, party: false, statusIcons: false, gauges: false, damage: false, repeats: false, bursts: false, holds: false, notes: false };
    const doc = rotationOf(job, [A.hardSlash, A.syphon, A.souleater], 0);
    doc.settings.fight = 30;
    doc.settings.party = [{ buff: "SCH.chain", first: 7 }];
    const hidden = draw(doc, off).track;
    expect([hidden.statuses.length, hidden.party.length, hidden.gauges.length, hidden.bars.length, hidden.bursts.length, hidden.passes.length]).toEqual([0, 0, 0, 0, 0, 0]);
    expect(hidden.boxes.length).toBe(3);
    expect(hidden.showNames).toBe(false);
    const shown = draw(doc).track;
    expect(shown.party.length).toBe(1);
    expect(shown.bursts.length).toBe(1);
    expect(shown.boxes.length).toBe(12);
    expect(shown.passes.map((p) => p.n)).toEqual([2, 3, 4]);
    expect(shown.loopX).toBe(toX(shown.scale, 0));
  });

  describe("the status icons", () => {
    afterEach(() => TestBed.resetTestingModule());

    /** The track in the page, with a party buff, one of the user's own and the View as given. */
    function render(view: RotationView) {
      const doc = exampleOf(job);
      doc.settings.party = [
        { buff: "SCH.chain", first: 7 },
        { buff: "custom:1", first: 2, custom: { name: "Mine", duration: 10, every: 0, damage: 0.1, critical: 0, directHit: 0 } },
      ];
      const result = simulate(job, doc);
      TestBed.configureTestingModule({ imports: [RotationTrackComponent], providers: [provideTranslateService()] });
      const fixture = TestBed.createComponent(RotationTrackComponent);
      const inputs = {
        job, result, view, scale: makeScale(44, -3, result.end, 0.65), buffs: doc.settings.party,
        // as the page names them
        buffName: (key: string) => ({ name: { en: key, de: key, fr: key, ja: key, cn: key }, icon: partyStatusIcon(partyBuff(key)?.status) }),
      };
      Object.entries(inputs).forEach(([key, value]) => fixture.componentRef.setInput(key, value));
      fixture.detectChanges();
      const root: HTMLElement = fixture.nativeElement;
      const sources = (selector: string) => [...root.querySelectorAll<HTMLImageElement>(selector)].map((img) => img.getAttribute("src"));
      return { fixture, root, sources };
    }
    const chain = () => partyStatusIcon(partyBuff("SCH.chain").status);
    const own = ".rt-lane:not(.party) .rt-label img";

    it("are at the names of the statuses and on their bars, taking no part in dragging", () => {
      const { root, sources } = render(DEFAULT_VIEW);
      const lanes = root.querySelectorAll(".rt-lane:not(.party):not(.rt-party-head)").length;
      expect(lanes).toBeGreaterThan(5);
      expect(sources(own).length).toBe(lanes);
      // Delirium counts 3, 2, 1 down with its weaponskills
      const row = [...root.querySelectorAll(".rt-lane")].find((r) => r.querySelector(".rt-label").textContent.trim() === "Delirium");
      const marks = [...row.querySelector(".rt-span").querySelectorAll<HTMLImageElement>("img.rt-status")];
      expect(marks.map((m) => m.getAttribute("src"))).toEqual([217149, 217148, 217147].map((id) => `/assets/images/statuses/${id}.webp`));
      expect(marks.every((m) => m.getAttribute("draggable") === "false" && m.getAttribute("alt") === "")).toBe(true);
      expect(parseFloat(marks[1].style.left)).toBeGreaterThan(0);
      // a party buff's on its bar; none for the user's own
      expect(sources(".rt-lane.party .rt-span img")).toEqual([chain()]);
      expect(sources(".rt-lane.party .rt-label img")).toEqual([chain()]);
    });

    it("are gone when the option is off, but for the one at a party buff's name", () => {
      const { root, sources } = render({ ...DEFAULT_VIEW, statusIcons: false });
      expect(sources(own)).toEqual([]);
      expect(root.querySelectorAll(".rt-status").length).toBe(0);
      expect(sources(".rt-lane.party .rt-label img")).toEqual([chain()]);
    });

    it("are in the Add list and in the panel of a party buff, whatever the option", () => {
      for (const statusIcons of [true, false]) {
        const { fixture, root, sources } = render({ ...DEFAULT_VIEW, statusIcons });
        root.querySelector<HTMLElement>(".rt-add").click();
        fixture.detectChanges();
        const listed = sources(".rt-pick-row img");
        expect(listed.length).toBe(root.querySelectorAll(".rt-pick-row").length);
        expect(listed).toEqual(fixture.componentInstance.options.map((o) => partyStatusIcon(partyBuff(o.setting.buff).status)));
        root.querySelector<HTMLElement>(".rt-buff-label").click();
        fixture.detectChanges();
        expect(sources(".rt-panel-head img")).toEqual([chain()]);
        TestBed.resetTestingModule();
      }
    });

    it("are on the card under the pointer", () => {
      const { track } = draw(exampleOf(job));
      const at = { clientX: 300, clientY: 150 } as PointerEvent;
      track.overBar(at, track.statuses[0], track.statuses[0].bars[0]);
      expect(track.hover.icon).toBe(job.statuses.find((s) => s.id === "darkside").icon);
      const off = draw(exampleOf(job), { ...DEFAULT_VIEW, statusIcons: false }).track;
      off.overBar(at, off.statuses[0], off.statuses[0].bars[0]);
      expect(off.hover.icon).toBeUndefined();
    });
  });

  describe("with the repeats of the loop hidden", () => {
    /** A loop from the pull played for two and a half minutes, with a party buff and a downtime in its repeats. */
    const looped = () => {
      const doc = rotationOf(job, [A.hardSlash, A.edge, A.syphon, A.souleater], 0);
      doc.settings.fight = 150;
      doc.settings.party = [{ buff: "SCH.chain", first: 2 }];
      doc.settings.downtime = [[5, 9], [30, 40]];
      return doc;
    };
    /** Everything the track draws along time, as [what, from, to] in pixels. */
    const drawn = (track: RotationTrackComponent): [string, number, number][] => [
      ...track.boxes.map((b): [string, number, number] => ["step", b.x, b.x + b.rail]),
      ...track.statuses.flatMap((l) => l.bars.map((b): [string, number, number] => [l.key, b.x, b.x + b.width])),
      ...track.party.flatMap((l) => l.bars.map((b): [string, number, number] => [l.key, b.x, b.x + b.width])),
      ...track.bursts.map((b): [string, number, number] => ["burst", b.x, b.x + b.width]),
      ...track.downtime.map((b): [string, number, number] => ["downtime", b.x, b.x + b.width]),
      ...track.gauges.flatMap((g) => g.points.slice(1).map(([time]): [string, number, number] => [g.key, toX(track.scale, time), toX(track.scale, time)])),
      ...track.bars.map((b): [string, number, number] => ["damage", b.x, b.x + b.width]),
      ...track.passes.map((p): [string, number, number] => ["pass", p.x, p.x]),
    ];

    it("draws nothing after the start of the second pass", () => {
      const doc = looped();
      const { track } = draw(doc, { ...DEFAULT_VIEW, repeats: false });
      const second = track.result.placed.find((p) => p.pass === 1).at;
      expect(track.result.loop.passes).toBeGreaterThan(2);
      const end = toX(track.scale, second);
      expect(track.endX).toBeCloseTo(end, 6);
      const past = drawn(track).filter(([, from, to]) => from >= end - 1e-6 || to > end + 1e-6);
      expect(past).toEqual([]);
      // each kind of lane is still drawn before it
      const kinds = new Set(drawn(track).map(([what]) => what));
      for (const kind of ["step", "darkside", "SCH.chain", "burst", "downtime", "blood", "damage"]) {
        expect(kinds.has(kind)).toBe(true);
      }
      // a gauge's line ends there too
      expect(track.gauges[0].path.endsWith(`H${+end.toFixed(1)}`)).toBe(true);
      // the average stays the whole fight's
      expect(track.average * Math.max(...track.bars.map((b) => b.dps))).toBeCloseTo(track.result.total.dps, 6);
    });

    it("draws to the end of the fight while the repeats are shown", () => {
      const { track } = draw(looped());
      const end = toX(track.scale, track.result.end);
      expect(track.endX).toBe(end);
      const second = toX(track.scale, track.result.placed.find((p) => p.pass === 1).at);
      const after = drawn(track).filter(([, from]) => from > second + 1e-6).map(([what]) => what);
      for (const kind of ["step", "SCH.chain", "burst", "downtime", "damage", "pass"]) {
        expect(after).toContain(kind);
      }
      expect(track.bars[track.bars.length - 1].to).toBe(track.result.end);
      expect(track.downtime.map((b) => [b.from, b.to])).toEqual([[5, 9], [30, 40]]);
    });

    it("reads a gauge only up to where the track ends", () => {
      const { track } = draw(looped(), { ...DEFAULT_VIEW, repeats: false });
      const second = track.result.placed.find((p) => p.pass === 1).at;
      track.overGauge({ clientX: 132 + toX(track.scale, 50), clientY: 150 } as PointerEvent, track.gauges[0]);
      expect(track.hover.lines[0].startsWith(`${clock(second)}:`)).toBe(true);
    });
  });

  it("grows the row of steps by the levels of the steps moved out of the way, and only then", () => {
    // nothing moved: the track is drawn as before
    const usual = draw(exampleOf(job)).track;
    expect([usual.weaveStack, usual.gcdStack]).toEqual([0, 0]);
    // two abilities that need Darkside, pressed where Rampart is used, and Bloodspiller without Blood where Syphon Strike is
    const { track } = draw(rotationOf(job, [A.hardSlash, A.shadowbringer, A.shadowbringer, A.rampart, A.bloodspiller, A.syphon]));
    expect(track.boxes.map((b) => b.stack)).toEqual([0, 1, 2, 0, 1, 0]);
    expect([track.weaveStack, track.gcdStack]).toEqual([2, 1]);
    // a potion of the loop passed over in the repeats: with them hidden, nothing moved is drawn
    const loop = rotationOf(job, [A.hardSlash, POTION, A.edge, A.syphon, A.souleater], 0);
    loop.settings.fight = 20;
    expect(draw(loop).track.weaveStack).toBe(1);
    expect(draw(loop, { ...DEFAULT_VIEW, repeats: false }).track.weaveStack).toBe(0);
  });

  it("hides the names when the track is zoomed far out", () => {
    const { track } = draw(exampleOf(job));
    track.scale = makeScale(20, -3, track.result.end, 0.65);
    track.ngOnChanges({ scale: new SimpleChange(null, track.scale, false) });
    expect(track.showNames).toBe(false);
  });

  it("marks the selected step, in its first pass only", () => {
    const doc = rotationOf(job, [A.hardSlash, A.syphon, A.souleater], 0);
    doc.settings.fight = 20;
    const { track } = draw(doc);
    track.selected = { part: "main", index: 1 };
    expect(track.boxes.map((b) => track.isSelected(b))).toEqual([false, true, false, false, false, false, false, false]);
    track.selected = { part: "prepull", index: 1 };
    expect(track.boxes.some((b) => track.isSelected(b))).toBe(false);
  });

  it("tells where a drop lands: by time before the pull, by order after it", () => {
    const { track, host } = draw(exampleOf(job));
    const x = (time: number) => 132 + toX(track.scale, time) - host.scrollLeft;
    expect(track.dropAt(x(-2.04), 200, 20, 20)).toEqual({ part: "prepull", at: -2, x: toX(track.scale, -2) });
    // just after Hard Slash at 1.5 s: before Living Shadow, the third step
    const main = track.dropAt(x(2), 200, 20, 20);
    expect(main).toMatchObject({ part: "main", index: 2, intoLoop: false });
    // after everything, with the track scrolled there: at the end
    host.scrollLeft = 600;
    expect(track.dropAt(x(21.4), 200, 20, 20)).toMatchObject({ part: "main", index: 20 });
    host.scrollLeft = 0;
    // outside the track: nowhere
    expect(track.dropAt(900, 200, 20, 20)).toBeNull();
    expect(track.dropAt(400, 50, 20, 20)).toBeNull();
    expect(track.timeAt(x(7.5))).toBeCloseTo(7.5, 6);
  });

  it("places a drop in a gap between two GCDs by its zones, and leaves the caret before the next step", () => {
    const { track } = draw(exampleOf(job));
    const x = (time: number) => 132 + toX(track.scale, time);
    const half = track.scale.gcd / 2 / track.scale.pps;
    // Hard Slash at 1.5 s, Living Shadow, Syphon Strike at 4 s: the gap runs between their icons' middles
    const from = 1.5 + half;
    const to = 4 + half;
    const left = from + (to - from) * 0.3;
    const right = from + (to - from) * 0.7;
    expect(track.dropAt(x(left), 200, 20, 20)).toMatchObject({ part: "main", index: 2, wantsLate: false });
    const behind = track.dropAt(x(right), 200, 20, 20);
    // behind Living Shadow, the last before Syphon Strike, in the right half: a late weave is asked
    expect(behind).toMatchObject({ part: "main", index: 3, wantsLate: true });
    // where the ability lands is the page's to say, from the simulation: the track puts the caret
    // before the step it goes in front of
    expect(behind.x).toBeCloseTo(toX(track.scale, 4) - 3, 6);
    expect(behind).not.toHaveProperty("late");
    // Living Shadow dragged leaves the gap empty: its right half asks for a late weave
    const shadow = { part: "main" as const, index: 2 };
    expect(track.dropAt(x(right), 200, 20, 20, shadow)).toMatchObject({ part: "main", index: 3, wantsLate: true });
    expect(track.dropAt(x(left), 200, 20, 20, shadow)).toMatchObject({ part: "main", index: 3, wantsLate: false });
    // before the middle of the first GCD: by the steps' middles, never late
    expect(track.dropAt(x(0.2), 200, 20, 20)).toMatchObject({ part: "main", wantsLate: false });
  });

  it("scrolls when a drag is near an edge, and to a time that is out of sight", () => {
    const { track, host } = draw(exampleOf(job));
    track.nudge(790);
    expect(host.scrollLeft).toBe(18);
    track.nudge(140);
    expect(host.scrollLeft).toBe(0);
    track.nudge(400);
    expect(host.scrollLeft).toBe(0);
    track.reveal(20);
    expect(host.scrollLeft).toBe(toX(track.scale, 20) - 200);
    track.scrollBy(-50);
    expect(host.scrollLeft).toBe(toX(track.scale, 20) - 250);
  });

  describe("the wheel", () => {
    /** A wheel event with a spy on preventDefault. */
    const wheel = (init: Partial<WheelEvent>) => {
      const prevented = jest.fn();
      const event = { deltaX: 0, deltaY: 0, deltaMode: 0, shiftKey: false, ctrlKey: false, metaKey: false, ...init, preventDefault: prevented } as unknown as WheelEvent;
      return { event, prevented };
    };

    it("moves the track along time", () => {
      const { track, host } = draw(exampleOf(job));
      const down = wheel({ deltaY: 100 });
      track.onWheel(down.event);
      expect(host.scrollLeft).toBe(100);
      expect(host.scrollTop).toBe(0);
      expect(down.prevented).toHaveBeenCalled();
      track.onWheel(wheel({ deltaY: -30 }).event);
      expect(host.scrollLeft).toBe(70);
    });

    it("counts a wheel that moves in lines or in pages in pixels", () => {
      const { track, host } = draw(exampleOf(job));
      track.onWheel(wheel({ deltaY: 3, deltaMode: 1 }).event);
      expect(host.scrollLeft).toBe(120);
      track.onWheel(wheel({ deltaY: 1, deltaMode: 2 }).event);
      expect(host.scrollLeft).toBe(920);
    });

    it("moves the lanes up and down with Shift, however the browser reports it", () => {
      const { track, host } = draw(exampleOf(job));
      const shifted = wheel({ deltaY: 50, shiftKey: true });
      track.onWheel(shifted.event);
      expect(host.scrollTop).toBe(50);
      expect(host.scrollLeft).toBe(0);
      expect(shifted.prevented).toHaveBeenCalled();
      track.onWheel(wheel({ deltaX: -20, shiftKey: true }).event);
      expect(host.scrollTop).toBe(30);
      expect(host.scrollLeft).toBe(0);
    });

    it("leaves Ctrl and a sideways swipe to the browser", () => {
      const { track, host } = draw(exampleOf(job));
      for (const init of [{ deltaY: 100, ctrlKey: true }, { deltaY: 100, metaKey: true }, { deltaX: 60, deltaY: 10 }]) {
        const { event, prevented } = wheel(init);
        track.onWheel(event);
        expect(prevented).not.toHaveBeenCalled();
      }
      expect([host.scrollLeft, host.scrollTop]).toEqual([0, 0]);
    });
  });

  it("tells about what the pointer is over", () => {
    const { track } = draw(exampleOf(job));
    const at = (clientX: number) => ({ clientX, clientY: 150 } as PointerEvent);
    const hard = track.boxes.find((b) => b.placed.action.id === A.hardSlash);
    track.overStep(at(300), hard);
    expect(track.hover.title).toBe("Hard Slash");
    expect(track.hover.lines[0]).toBe("0:01  (1.5 s)");
    expect(track.hover.lines[1]).toContain("300 × 1.19");
    expect(track.hover.bad).toBeUndefined();
    track.overBar(at(300), track.statuses[0], track.statuses[0].bars[0]);
    expect(track.hover.title).toBe("Darkside");
    expect(track.hover.lines[0]).toContain("0:00 – 0:21");
    track.overGauge(at(132 + toX(track.scale, 7)), track.gauges[0]);
    expect(track.hover.lines[0]).toBe("0:07:  20 / 100");
    track.overDamage(at(132 + toX(track.scale, 12)));
    expect(track.hover.title).toBe("0:10 – 0:12");
    track.overDamage(at(132 + toX(track.scale, 40)));
    expect(track.hover).toBeNull();
    // a step woven late says so, the others nothing
    track.overStep(at(300), hard);
    expect(track.hover.note).toBeUndefined();
    const doc = exampleOf(job);
    doc.steps[2] = { a: A.livingShadow, o: { [LATE_WEAVE]: true } };
    const woven = draw(doc).track;
    woven.overStep(at(300), woven.boxes.find((b) => b.placed.action.id === A.livingShadow));
    expect(woven.hover.note).toBe("rotation.hover.late");
    track.lang = "de";
    track.overStep(at(300), hard);
    expect(track.hover.title).toBe("Harter Schlitzer");
    track.leave();
    expect(track.hover).toBeNull();
  });

  it("says that a step cannot be used", () => {
    const { track } = draw(rotationOf(job, [A.hardSlash, A.bloodspiller, 424242]));
    track.overStep({ clientX: 300, clientY: 150 } as PointerEvent, track.boxes[1]);
    expect(track.hover.bad).toBe("rotation.hover.cannot");
    expect(track.hasWarning(track.boxes[1].placed)).toBe(false);
    track.overStep({ clientX: 300, clientY: 150 } as PointerEvent, track.boxes[2]);
    expect(track.hover.title).toBe("?");
  });

  describe("the party's buffs", () => {
    const withBuffs = () => {
      const doc = exampleOf(job);
      doc.settings.fight = 300;
      doc.settings.party = [{ buff: "SCH.chain", first: 7 }, { buff: "DNC.devilment", first: 7.2, off: true }];
      const drawn = draw({ ...doc, loopStart: 0 });
      const changed: any[] = [];
      const removed: string[] = [];
      const moved: any[] = [];
      drawn.track.buffChanged.subscribe((b) => changed.push(b));
      drawn.track.buffRemoved.subscribe((k) => removed.push(k));
      drawn.track.buffMoved.subscribe((m) => moved.push(m));
      return { ...drawn, changed, removed, moved };
    };
    const click = { stopPropagation: () => undefined, currentTarget: { getBoundingClientRect: () => ({ top: 250 }) } } as unknown as Event;

    it("has a lane for each buff, empty for one that is off", () => {
      const { track } = withBuffs();
      expect(track.party.map((l) => [l.key, l.bars.length])).toEqual([["SCH.chain", 3], ["DNC.devilment", 0]]);
      expect(track.isOff("DNC.devilment")).toBe(true);
      expect(track.isOff("SCH.chain")).toBe(false);
    });

    it("does not offer a job the buff it gives itself", async () => {
      const { track } = withBuffs();
      expect(track.options.some((o) => o.setting.buff === "DRG.litany")).toBe(true);
      track.job = await loadRotationJob("DRG");
      expect(track.options.some((o) => o.setting.buff === "DRG.litany")).toBe(false);
      expect(track.options.some((o) => o.setting.buff === "MNK.brotherhood")).toBe(true);
      track.job = job;
    });

    it("offers the buffs that are not there yet, and adds the one picked", () => {
      const { track, changed } = withBuffs();
      track.openPicker(click);
      expect(track.panel).toEqual({ mode: "pick", y: 4 });
      const options = track.options;
      expect(options.some((o) => o.setting.buff === "SCH.chain")).toBe(false);
      const litany = options.find((o) => o.setting.buff === "DRG.litany");
      expect(litany.job).toBe("DRG");
      expect(litany.effect[0]).toEqual({ key: "rotation.settings.effect.critical", params: { percent: 10 } });
      track.add(litany);
      expect(changed).toEqual([{ buff: "DRG.litany", first: 5.6 }]);
      expect(track.panel).toMatchObject({ mode: "edit", key: "DRG.litany" });
      // pressed again, the list closes
      track.openPicker(click);
      track.openPicker(click);
      expect(track.panel).toBeNull();
    });

    it("makes a buff of the user's own, where the track is scrolled to", () => {
      const { track, changed, host } = withBuffs();
      host.scrollLeft = toX(track.scale, 60) - 80;
      track.addCustom();
      expect(changed[0]).toEqual({ buff: "custom:1", first: 60, custom: { name: "Buff", duration: 20, every: 120, damage: 0.05, critical: 0, directHit: 0 } });
      track.buffs = [...track.buffs, changed[0]];
      expect(track.panelCustom.name).toBe("Buff");
      track.setCustom(changed[0], "damage", { target: { value: "8" } } as unknown as Event);
      track.setCustom(changed[0], "every", { target: { value: "0" } } as unknown as Event);
      track.setCustom(changed[0], "duration", { target: { value: "x" } } as unknown as Event);
      track.setName(changed[0], { target: { value: "  Trick  " } } as unknown as Event);
      expect(changed[1].custom.damage).toBeCloseTo(0.08, 10);
      expect(changed[2].custom.every).toBe(0);
      expect(changed[3].custom.name).toBe("Trick");
      expect(changed.length).toBe(4);
      expect(track.percent(0.075)).toBe(7.5);
    });

    it("changes when a buff is first used, switches it and removes it", () => {
      const { track, changed, removed } = withBuffs();
      track.openEditor(click, "SCH.chain");
      expect(track.panelBuff).toEqual({ buff: "SCH.chain", first: 7 });
      expect(track.panelCustom).toBeUndefined();
      expect(track.effectOf(track.panelBuff)[0].key).toBe("rotation.settings.effect.critical");
      track.setFirst(track.panelBuff, { target: { value: "9.26" } } as unknown as Event);
      track.toggle(track.panelBuff);
      expect(changed).toEqual([{ buff: "SCH.chain", first: 9.3 }, { buff: "SCH.chain", first: 7, off: true }]);
      track.remove("SCH.chain");
      expect(removed).toEqual(["SCH.chain"]);
      expect(track.panel).toBeNull();
    });

    it("moves a use that is dragged, and opens the buff when it is only pressed", () => {
      const { track, moved } = withBuffs();
      const second = track.party[0].bars[1];
      const down = (x: number) => ({ button: 0, clientX: x, clientY: 300, preventDefault: () => undefined, stopPropagation: () => undefined } as unknown as PointerEvent);
      track.buffDown(down(500), "SCH.chain", second);
      window.dispatchEvent(new MouseEvent("pointermove", { clientX: 588 }));
      expect(track.buffDrag).toEqual({ key: "SCH.chain", index: 1, dx: 88 });
      // the use and the ones after it are drawn where they would go; the one before stays
      expect(track.party[0].bars.map((b) => track.dragOffset("SCH.chain", b))).toEqual([0, 88, 88]);
      window.dispatchEvent(new MouseEvent("pointerup"));
      expect(moved).toEqual([{ key: "SCH.chain", index: 1, seconds: 2 }]);
      expect(track.buffDrag).toBeNull();

      // a later use cannot come before its recast is over; the first cannot go before the pull
      track.buffDown(down(500), "SCH.chain", second);
      window.dispatchEvent(new MouseEvent("pointermove", { clientX: 300 }));
      expect(track.buffDrag).toBeNull();
      window.dispatchEvent(new MouseEvent("pointerup"));
      expect(track.panel).toMatchObject({ mode: "edit", key: "SCH.chain" });
      track.buffDown(down(500), "SCH.chain", track.party[0].bars[0]);
      window.dispatchEvent(new MouseEvent("pointermove", { clientX: 0 }));
      window.dispatchEvent(new MouseEvent("pointerup"));
      expect(moved[1]).toEqual({ key: "SCH.chain", index: 0, seconds: -7 });
    });

    it("closes its panel on a press elsewhere or on Escape", () => {
      const { track } = withBuffs();
      track.openEditor(click, "SCH.chain");
      const inside = document.createElement("div");
      inside.className = "rt-panel";
      track.onDocumentDown({ target: inside } as unknown as Event);
      expect(track.panel).not.toBeNull();
      track.onDocumentDown({ target: document.body } as unknown as Event);
      expect(track.panel).toBeNull();
      track.openEditor(click, "SCH.chain");
      track.onEscape();
      expect(track.panel).toBeNull();
    });
  });

  it("scrolls the track when its empty part is dragged, and tells a click on it", () => {
    const { track, host } = draw(exampleOf(job));
    let cleared = 0;
    track.cleared.subscribe(() => cleared++);
    host.scrollLeft = 200;
    track.panStart({ button: 0, clientX: 500 } as PointerEvent);
    window.dispatchEvent(new MouseEvent("pointermove", { clientX: 440 }));
    expect(host.scrollLeft).toBe(260);
    window.dispatchEvent(new MouseEvent("pointerup"));
    expect(cleared).toBe(0);
    track.panStart({ button: 0, clientX: 500 } as PointerEvent);
    window.dispatchEvent(new MouseEvent("pointerup"));
    expect(cleared).toBe(1);
    track.panStart({ button: 2, clientX: 500 } as PointerEvent);
    window.dispatchEvent(new MouseEvent("pointermove", { clientX: 100 }));
    expect(host.scrollLeft).toBe(260);
  });
});
