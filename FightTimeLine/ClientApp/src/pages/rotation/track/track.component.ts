import { ChangeDetectionStrategy, Component, ElementRef, EventEmitter, HostListener, Input, OnChanges, Optional, Output, SimpleChanges, ViewChild } from "@angular/core";
import { NgTemplateOutlet } from "@angular/common";
import { TranslatePipe, TranslateService } from "@ngx-translate/core";
import type { Translation } from "../../../core/Models";
import { CustomScrollDirective } from "../../../helpers/customScroll.directive";
import { StepPick } from "../../../core/Rotation/edit";
import { CustomBuff, PartyBuffSetting, RotationJob } from "../../../core/Rotation/model";
import { BuffWindow, cleanCustomBuff, defOf, isCustom, newCustomBuff, partyBuffsFor } from "../../../core/Rotation/partyBuffs";
import { PlacedStep, SimResult } from "../../../core/Rotation/simulate";
import {
  burstBands, clock, damageBars, DamageBar, downtimeBands, dropIndex, effectParts, gapDrop, gaugeCharts, GaugeChart, Lane, LaneBar, partyLanes,
  RotationView, Scale, seconds, shownEnd, statusLanes, StepBox, stepBoxes, Tick, ticks, toTime, toX, valueAt, wastedToTell,
} from "../rotation.view";
import { switched } from "../settings/settings.component";

/**
 * Where a dragged action would go, and where its caret stands (`x`). After the pull:
 * `wantsLate` when the point is in the right half of an empty gap between two GCDs, which asks for a
 * late weave (`gapDrop`); `late` and `bad` are what the page's preview of the drop says of the step
 * where it lands: woven late, or one that cannot be used there.
 */
export type DropTarget =
  | { part: "prepull"; at: number; x: number }
  | { part: "main"; index: number; intoLoop: boolean; x: number; wantsLate: boolean; late?: boolean; bad?: boolean };

/** What the pointer is over, for the card that tells about it. */
export interface TrackHover {
  x: number;
  y: number;
  title: string;
  icon?: string;
  lines: string[];
  /** Translation keys of what is wrong with it, and of a remark about it. */
  bad?: string;
  note?: string;
  /** The note of the rotation's author on the ability, as it was written. */
  authorNote?: string;
}

/** A buff the Add list offers. */
export interface BuffOption {
  setting: PartyBuffSetting;
  name: Translation;
  icon?: string;
  job: string;
  effect: { key: string; params: Record<string, number> }[];
}

/** The panel of the party's buffs: the list to add from, or one buff being changed. */
interface BuffPanel {
  mode: "pick" | "edit";
  /** The buff being changed. */
  key?: string;
  y: number;
}

/** The key of a step's note: its part and its place in that. */
export const noteKey = (part: PlacedStep["part"] | "main", index: number): string => `${part === "prepull" ? "before" : "main"}:${index}`;

const GAUGE_HEIGHT = 30;
const DAMAGE_HEIGHT = 46;
/** Seconds of damage in one bar: about a global cooldown. */
const BUCKET = 2.5;

/**
 * The rotation over time: abilities over the rail of weaponskills, then the lanes that show
 * what the rotation does (statuses, party buffs, gauges, damage). It draws and reports what the
 * pointer does; the page owns the rotation and changes it.
 */
@Component({
  selector: "rotation-track",
  templateUrl: "./track.component.html",
  styleUrls: ["./track.component.css"],
  changeDetection: ChangeDetectionStrategy.Eager,
  imports: [NgTemplateOutlet, TranslatePipe, CustomScrollDirective],
})
export class RotationTrackComponent implements OnChanges {
  @Input() job: RotationJob;
  @Input() result: SimResult;
  @Input() scale: Scale;
  @Input() view: RotationView;
  @Input() lang = "en";
  @Input() selected: StepPick | null = null;
  /** Where the action being dragged would land. */
  @Input() drop: DropTarget | null = null;
  /** Names and icons of the party's buffs, which the app's job data has. */
  @Input() buffName: (key: string) => { name: Translation; icon?: string };
  /** Formats a number for the page's language. */
  @Input() format: (value: number) => string = (v) => String(Math.round(v));
  /** The buffs of the rotation's settings: the party's and the user's own. */
  @Input() buffs: PartyBuffSetting[] = [];
  /** The steps (their index in the rotation) held to their time in an FFLogs log. */
  @Input() held: ReadonlySet<number> = new Set();
  /** The notes on the steps, by `noteKey`. */
  @Input() notes: ReadonlyMap<string, string> = new Map();

  /** A step was pressed: the page selects it, and moves it if the pointer then moves. */
  @Output() stepDown = new EventEmitter<{ event: PointerEvent; placed: PlacedStep }>();
  /** The empty track was clicked. */
  @Output() cleared = new EventEmitter<void>();
  @Output() loopDown = new EventEmitter<PointerEvent>();
  /** A buff was added or changed: the setting to put in. */
  @Output() buffChanged = new EventEmitter<PartyBuffSetting>();
  @Output() buffRemoved = new EventEmitter<string>();
  /** A use of a buff was dragged along the track. */
  @Output() buffMoved = new EventEmitter<{ key: string; index: number; seconds: number }>();

  @ViewChild("scroller", { static: true }) scroller: ElementRef<HTMLElement>;
  @ViewChild("plot", { static: true }) plot: ElementRef<HTMLElement>;

  boxes: StepBox[] = [];
  /** The boxes (their id) that get a pin: the held steps, with the View option on. */
  pinned = new Set<number>();
  /** The boxes (their id) with a note, and the note: with the View option on. */
  noted = new Map<number, string>();
  /** The highest level of the abilities and of the weaponskills that moved out of the way: the row grows by as many. */
  weaveStack = 0;
  gcdStack = 0;
  axis: Tick[] = [];
  statuses: Lane[] = [];
  party: Lane[] = [];
  bursts: LaneBar[] = [];
  downtime: LaneBar[] = [];
  gauges: GaugeChart[] = [];
  bars: DamageBar[] = [];
  /** The average damage a second, as a share of the tallest bar. */
  average = 0;
  pullX = 0;
  /** Where the track ends: the fight's end, or where the loop starts again when its repeats are hidden. */
  end = 0;
  endX = 0;
  loopX: number | null = null;
  passes: { x: number; n: number }[] = [];
  showNames = true;
  hover: TrackHover | null = null;
  panel: BuffPanel | null = null;
  /** A use of a buff being dragged, and how far in pixels. */
  buffDrag: { key: string; index: number; dx: number } | null = null;

  constructor(@Optional() private translate?: TranslateService) {}

  readonly gaugeHeight = GAUGE_HEIGHT;
  readonly damageHeight = DAMAGE_HEIGHT;

  ngOnChanges(changes: SimpleChanges): void {
    if (!this.result || !this.scale || !this.job) {
      return;
    }
    if (changes.result || changes.scale || changes.view || changes.job || changes.buffs || changes.held || changes.notes) {
      this.rebuild();
    }
  }

  private rebuild(): void {
    const { result, scale, job, view } = this;
    this.showNames = view.names && scale.pps >= 30;
    this.boxes = stepBoxes(result, scale, view.repeats);
    // only the first pass: a repeat of the loop is past its step's time
    this.pinned = new Set(view.holds
      ? this.boxes.filter((b) => b.placed.pass === 0 && b.placed.part !== "prepull" && this.held?.has(b.placed.index)).map((b) => b.id)
      : []);
    this.noted = new Map();
    if (view.notes && this.notes?.size) {
      // a repeat of the loop says it no second time
      for (const { id, placed } of this.boxes) {
        const note = placed.pass === 0 ? this.notes.get(noteKey(placed.part, placed.index)) : undefined;
        if (note) {
          this.noted.set(id, note);
        }
      }
    }
    this.weaveStack = 0;
    this.gcdStack = 0;
    for (const box of this.boxes) {
      if (box.placed.action?.gcd) {
        this.gcdStack = Math.max(this.gcdStack, box.stack);
      } else {
        this.weaveStack = Math.max(this.weaveStack, box.stack);
      }
    }
    this.axis = ticks(scale);
    this.pullX = toX(scale, 0);
    // with the repeats hidden every lane ends where the loop starts again
    const end = shownEnd(result, view.repeats);
    this.end = end;
    this.endX = toX(scale, end);
    this.loopX = result.loop ? toX(scale, result.loop.at) : null;
    this.passes = [];
    if (result.loop && view.repeats) {
      // the start of each repeat, from its first step
      const seen = new Set<number>();
      for (const placed of result.placed) {
        if (placed.pass > 0 && placed.ok && !seen.has(placed.pass)) {
          seen.add(placed.pass);
          this.passes.push({ x: toX(scale, placed.at), n: placed.pass + 1 });
        }
      }
    }
    const windows: BuffWindow[] = result.cfg.buffs.windows;
    this.statuses = view.statuses ? statusLanes(result, job, scale, end, view.statusIcons) : [];
    this.party = view.party && this.buffName ? partyLanes(windows, (this.buffs || []).map((b) => b.buff), scale, end, this.buffName, view.statusIcons) : [];
    if (this.panel?.key && !this.buffOf(this.panel.key)) {
      this.panel = null;
    }
    this.bursts = view.bursts ? burstBands(windows, scale, end) : [];
    this.downtime = downtimeBands(result.cfg.downtime, scale, end);
    this.gauges = view.gauges ? gaugeCharts(result, job, scale, GAUGE_HEIGHT, end) : [];
    this.bars = view.damage ? damageBars(result.events, result.cfg.perPotency, scale, end, BUCKET) : [];
    const top = Math.max(1, ...this.bars.map((b) => b.dps));
    this.average = result.total.dps / top;
  }

  name(translation: Translation | undefined): string {
    return translation ? translation[this.lang as keyof Translation] || translation.en : "";
  }

  isSelected(box: StepBox): boolean {
    const s = this.selected;
    const p = box.placed;
    return !!s && p.pass === 0 && (s.part === "prepull") === (p.part === "prepull") && s.index === p.index;
  }

  hasWarning(placed: PlacedStep): boolean {
    return placed.ok && (placed.clip > 0.011 || placed.comboMissed || wastedToTell(placed).length > 0);
  }

  trackBox(_: number, box: StepBox): number {
    return box.id;
  }

  // ---- what the page asks

  /**
   * Where an action dropped at this point of the window would go; null outside the track. In a gap
   * between two GCDs by its zones (`gapDrop`; `dragged`, the step of the track being dragged, does
   * not count), elsewhere by the steps' middles (`dropIndex`). After the pull the caret stands before
   * the step it goes in front of; the page moves it to where the dropped step really lands.
   */
  dropAt(clientX: number, clientY: number, steps: number, loopStart: number, dragged?: StepPick | null): DropTarget | null {
    const host = this.scroller.nativeElement.getBoundingClientRect();
    if (clientX < host.left || clientX > host.right || clientY < host.top || clientY > host.bottom) {
      return null;
    }
    const plot = this.plot.nativeElement.getBoundingClientRect();
    const time = toTime(this.scale, clientX - plot.left);
    if (time < -0.05) {
      const at = Math.round(Math.max(time, -this.scale.before + 0.5) * 10) / 10;
      return { part: "prepull", at, x: toX(this.scale, at) };
    }
    const half = this.scale.gcd / 2 / this.scale.pps;
    const target = gapDrop(this.result, time, steps, loopStart, half, dragged) ?? { ...dropIndex(this.result, time, steps, loopStart, half), wantsLate: false };
    return { part: "main", ...target, x: this.caretX(target.index, steps) };
  }

  /** The time under a point of the window. */
  timeAt(clientX: number): number {
    return toTime(this.scale, clientX - this.plot.nativeElement.getBoundingClientRect().left);
  }

  private caretX(index: number, steps: number): number {
    const first = this.result.placed.filter((p) => p.part !== "prepull" && p.pass === 0);
    const at = first.find((p) => p.index >= index);
    if (at && index < steps) {
      return toX(this.scale, at.at) - 3;
    }
    const last = first[first.length - 1];
    return last ? toX(this.scale, Math.max(last.end, last.action?.gcd ? last.at + 2.5 : last.end)) : this.pullX;
  }

  /** Scrolls while a drag is near the left or right edge. */
  nudge(clientX: number): void {
    const host = this.scroller.nativeElement;
    const rect = host.getBoundingClientRect();
    if (clientX > rect.right - 48) {
      host.scrollLeft += 18;
    } else if (clientX < rect.left + 48 + 120) {
      host.scrollLeft -= 18;
    }
  }

  scrollBy(pixels: number): void {
    this.scroller.nativeElement.scrollLeft += pixels;
  }

  /**
   * The wheel moves the track along time, as the track is far wider than tall; with Shift it moves
   * the lanes up and down. A sideways swipe of a trackpad and Ctrl (the browser's zoom) are left to
   * the browser. It scrolls during a drag too: the drags read the pointer, not the scroll.
   */
  onWheel(event: WheelEvent): void {
    if (event.ctrlKey || event.metaKey) {
      return;
    }
    const host = this.scroller.nativeElement;
    if (event.shiftKey) {
      // some browsers already turn Shift+wheel into a sideways movement
      const delta = event.deltaY || event.deltaX;
      if (delta) {
        event.preventDefault();
        host.scrollTop += this.pixels(delta, event.deltaMode, host.clientHeight);
      }
      return;
    }
    if (Math.abs(event.deltaY) > Math.abs(event.deltaX)) {
      event.preventDefault();
      host.scrollLeft += this.pixels(event.deltaY, event.deltaMode, host.clientWidth);
    }
  }

  /** A wheel's movement in pixels: it may come in lines or in pages. */
  private pixels(delta: number, mode: number, page: number): number {
    return mode === 1 ? delta * 40 : mode === 2 ? delta * page : delta;
  }

  /** Brings a time into view, a little in from the left. */
  reveal(time: number): void {
    const host = this.scroller.nativeElement;
    const x = toX(this.scale, time);
    if (x < host.scrollLeft + 40 || x > host.scrollLeft + host.clientWidth - 260) {
      host.scrollLeft = Math.max(0, x - 200);
    }
  }

  // ---- the party's buffs, changed on the track

  buffOf(key: string): PartyBuffSetting | undefined {
    return (this.buffs || []).find((b) => b.buff === key);
  }

  isOff(key: string): boolean {
    return !!this.buffOf(key)?.off;
  }

  get panelBuff(): PartyBuffSetting | undefined {
    return this.panel?.key ? this.buffOf(this.panel.key) : undefined;
  }

  get panelCustom(): CustomBuff | undefined {
    const buff = this.panelBuff;
    return buff && isCustom(buff.buff) ? buff.custom : undefined;
  }

  /** The buffs of the catalogue that are not in the rotation yet. */
  get options(): BuffOption[] {
    const melee = !!this.job?.def.melee;
    return partyBuffsFor(this.job).filter((def) => !this.buffOf(def.key)).map((def) => ({
      setting: { buff: def.key, first: def.first },
      ...(this.buffName ? this.buffName(def.key) : { name: def.name }),
      job: def.job,
      effect: effectParts(def, melee),
    }));
  }

  effectOf(buff: PartyBuffSetting): { key: string; params: Record<string, number> }[] {
    const def = defOf(buff);
    return def ? effectParts(def, !!this.job?.def.melee) : [];
  }

  /** Where the panel goes: level with what opened it, moved up when it would not fit below. */
  private panelAt(event: Event, height: number): number {
    const host = this.scroller.nativeElement.getBoundingClientRect();
    const target = (event.currentTarget as HTMLElement).getBoundingClientRect();
    return Math.max(4, Math.min(target.top - host.top, host.height - height));
  }

  /** About how tall the panel of a buff is: one of the user's own has more to set. */
  private editorHeight(key: string): number {
    return isCustom(key) ? 440 : 230;
  }

  openPicker(event: Event): void {
    event.stopPropagation();
    this.panel = this.panel?.mode === "pick" ? null : { mode: "pick", y: this.panelAt(event, 330) };
  }

  openEditor(event: Event, key: string): void {
    event.stopPropagation();
    this.panel = this.panel?.key === key ? null : { mode: "edit", key, y: this.panelAt(event, this.editorHeight(key)) };
  }

  closePanel(): void {
    this.panel = null;
  }

  add(option: BuffOption): void {
    this.buffChanged.emit(option.setting);
    this.panel = { mode: "edit", key: option.setting.buff, y: this.panel?.y ?? 4 };
  }

  /** A buff of the user's own, first used where the track is scrolled to. */
  addCustom(): void {
    const host = this.scroller.nativeElement;
    const first = Math.max(0, Math.round(toTime(this.scale, host.scrollLeft + 80)));
    const buff = newCustomBuff(this.buffs || [], this.translate?.instant("rotation.buffs.customName") ?? "Buff", first);
    this.buffChanged.emit(buff);
    // a buff of one's own has more to set than the list was tall
    this.panel = { mode: "edit", key: buff.buff, y: Math.max(4, Math.min(this.panel?.y ?? 4, host.getBoundingClientRect().height - this.editorHeight(buff.buff))) };
  }

  remove(key: string): void {
    this.panel = null;
    this.buffRemoved.emit(key);
  }

  toggle(buff: PartyBuffSetting): void {
    this.buffChanged.emit(switched(buff));
  }

  private value(event: Event): number | null {
    const value = Number((event.target as HTMLInputElement).value);
    return Number.isFinite(value) ? value : null;
  }

  setFirst(buff: PartyBuffSetting, event: Event): void {
    const value = this.value(event);
    if (value !== null) {
      this.buffChanged.emit({ ...buff, first: Math.max(0, Math.round(value * 10) / 10) });
    }
  }

  setName(buff: PartyBuffSetting, event: Event): void {
    this.buffChanged.emit({ ...buff, custom: cleanCustomBuff({ ...buff.custom, name: (event.target as HTMLInputElement).value }, buff.custom.name) });
  }

  /** Sets a number of a custom buff; percents are kept as fractions. */
  setCustom(buff: PartyBuffSetting, field: "duration" | "every" | "damage" | "critical" | "directHit", event: Event): void {
    const value = this.value(event);
    if (value !== null) {
      const percent = field === "damage" || field === "critical" || field === "directHit";
      this.buffChanged.emit({ ...buff, custom: cleanCustomBuff({ ...buff.custom, [field]: percent ? value / 100 : value }, buff.custom.name) });
    }
  }

  percent(value: number): number {
    return Math.round(value * 1000) / 10;
  }

  /** A press on a use of a buff: dragged, it moves along the track; not moved, its buff opens. */
  buffDown(event: PointerEvent, key: string, laneBar: LaneBar): void {
    if (event.button !== 0) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    this.hover = null;
    const index = laneBar.index ?? 0;
    const buff = this.buffOf(key);
    // the first use cannot go before the pull; a later one cannot come before its recast is over
    const least = index === 0 ? -laneBar.from * this.scale.pps : -(buff?.delays?.[index] || 0) * this.scale.pps;
    const startX = event.clientX;
    const drag = { key, index, dx: 0 };
    const move = (e: PointerEvent) => {
      drag.dx = Math.max(least, e.clientX - startX);
      this.buffDrag = Math.abs(drag.dx) > 2 ? drag : null;
    };
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
      const moved = this.buffDrag;
      this.buffDrag = null;
      if (moved) {
        this.buffMoved.emit({ key, index, seconds: moved.dx / this.scale.pps });
      } else {
        const host = this.scroller.nativeElement.getBoundingClientRect();
        this.panel = { mode: "edit", key, y: Math.max(4, Math.min(event.clientY - host.top - 20, host.height - this.editorHeight(key))) };
      }
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
  }

  /** How far a use is drawn from its place while a use of its buff is dragged. */
  dragOffset(key: string, laneBar: LaneBar): number {
    const drag = this.buffDrag;
    return drag && drag.key === key && (laneBar.index ?? 0) >= drag.index ? drag.dx : 0;
  }

  @HostListener("document:pointerdown", ["$event"])
  onDocumentDown(event: Event): void {
    if (this.panel && !(event.target as HTMLElement | null)?.closest?.(".rt-panel, .rt-add, .rt-buff-label")) {
      this.panel = null;
    }
  }

  @HostListener("document:keydown.escape")
  onEscape(): void {
    this.panel = null;
  }

  /** Dragging the empty track scrolls it; a press without a move is a click on nothing. */
  panStart(event: PointerEvent): void {
    if (event.button !== 0) {
      return;
    }
    const host = this.scroller.nativeElement;
    const startX = event.clientX;
    const startScroll = host.scrollLeft;
    let moved = false;
    const move = (e: PointerEvent) => {
      moved = moved || Math.abs(e.clientX - startX) > 3;
      if (moved) {
        host.scrollLeft = startScroll - (e.clientX - startX);
      }
    };
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
      if (!moved) {
        this.cleared.emit();
      }
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
  }

  // ---- the card under the pointer

  private place(event: PointerEvent | MouseEvent): { x: number; y: number } {
    const host = this.scroller.nativeElement.getBoundingClientRect();
    return { x: Math.min(event.clientX - host.left + 14, host.width - 250), y: event.clientY - host.top + 16 };
  }

  overStep(event: PointerEvent, box: StepBox): void {
    const p = box.placed;
    const authorNote = this.noted.get(box.id);
    if (!p.action) {
      this.hover = { ...this.place(event), title: "?", lines: [], bad: "rotation.warning.unknownShort", authorNote };
      return;
    }
    const lines = [p.at < 0 ? `${seconds(p.at)} s` : `${clock(p.at)}  (${seconds(p.at)} s)`];
    if (p.ok && p.potency > 0) {
      lines.push(`${this.format(p.potency)} × ${p.factor.toFixed(2)}  ≈ ${this.format(p.damage)}`);
    }
    this.hover = {
      ...this.place(event),
      title: this.name(p.action.name),
      icon: p.action.icon,
      lines,
      bad: p.ok || p.skipped ? undefined : "rotation.hover.cannot",
      note: p.skipped ? "rotation.hover.skipped" : p.late ? "rotation.hover.late" : undefined,
      authorNote,
    };
  }

  overBar(event: PointerEvent, lane: Lane, laneBar: LaneBar): void {
    this.hover = {
      ...this.place(event),
      title: this.name(lane.name),
      icon: lane.icon,
      lines: [`${clock(Math.max(0, laneBar.from))} – ${clock(laneBar.to)}  (${seconds(laneBar.to - laneBar.from)} s)`],
    };
  }

  overGauge(event: PointerEvent, gauge: GaugeChart): void {
    const time = Math.max(0, Math.min(this.end, this.timeAt(event.clientX)));
    this.hover = {
      ...this.place(event),
      title: this.name(gauge.name),
      lines: [`${clock(time)}:  ${this.format(valueAt(gauge.points, time))} / ${this.format(gauge.max)}`],
    };
  }

  overDamage(event: PointerEvent): void {
    const time = this.timeAt(event.clientX);
    const found = this.bars.find((b) => time >= b.from && time < b.to);
    this.hover = found
      ? { ...this.place(event), title: `${clock(found.from)} – ${clock(found.to)}`, lines: [`≈ ${this.format(found.dps)} DPS`, `${this.format(found.pps)} / s`] }
      : null;
  }

  leave(): void {
    this.hover = null;
  }
}
