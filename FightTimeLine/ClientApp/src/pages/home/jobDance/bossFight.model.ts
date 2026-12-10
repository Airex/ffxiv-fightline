/**
 * The boss fight that now and then breaks into the dance: a boss spawns at the top of the stage
 * and the party fights it, dodging its mechanics, until the boss dies or the party wipes.
 *
 * Framework free: `planFight` plays the whole fight out up front, as a small simulation in time
 * order (party HP, deaths, raises, who holds aggro), and returns it as a script of timed events
 * for the component to play. Points are in percent of the stage, as in the dance; sizes of the
 * telegraphs and hit tests are in px of a stage of nominal size, which the player scales.
 */
import { DancePoint, PARTY_SIZE } from "./jobDance.model";

export type FightRole = "tank" | "healer" | "melee" | "ranged" | "caster";

export type Mechanic =
  | "raidwide" | "tankbuster" | "puddles" | "cleave" | "chariot" | "donut" | "stack" | "spread" | "charge";

/** What the boss casts: a mechanic, or the enrage that ends a fight the party could not finish. */
export type BossCast = Mechanic | "enrage";

export const MECHANICS: Mechanic[] = [
  "raidwide", "tankbuster", "puddles", "cleave", "chariot", "donut", "stack", "spread", "charge",
];

export type Ability = "slash" | "strike" | "arrow" | "spell" | "glare";

export type LimitStyle = "meteor" | "beam" | "strike";

export type Mark = "buster" | "stack" | "spread";

export type Outcome = "kill" | "wipe";

/** Telegraphs on the floor. Radii, widths and lengths in px of the nominal arena; angles in degrees, 90 = down. */
export type Shape =
  | { type: "circle"; x: number; y: number; r: number }
  | { type: "donut"; x: number; y: number; r: number; outer: number }
  | { type: "cone"; x: number; y: number; angle: number; spread: number; length: number }
  | { type: "line"; x: number; y: number; width: number };

export type FightEvent =
  | { at: number; kind: "spawn" }
  | { at: number; kind: "roar" }
  | { at: number; kind: "move"; slot: number; to: DancePoint }
  /** A party member hits the boss; `hp` is what the boss has left after it, 0 to 1. */
  | { at: number; kind: "attack"; slot: number; ability: Ability; amount: number; crit: boolean; hp: number }
  | { at: number; kind: "heal"; slot: number; target: number; amount: number; hp: number }
  | { at: number; kind: "aoeHeal"; slot: number; heals: { target: number; amount: number; hp: number }[] }
  | { at: number; kind: "autoAttack"; target: number; amount: number; hp: number }
  | { at: number; kind: "cast"; cast: BossCast; duration: number }
  | { at: number; kind: "telegraph"; id: number; cast: BossCast; shapes: Shape[]; marks: { slot: number; mark: Mark }[]; duration: number }
  | { at: number; kind: "resolve"; id: number; cast: BossCast }
  | { at: number; kind: "hurt"; slot: number; amount: number; hp: number }
  | { at: number; kind: "mitigate"; slot: number }
  | { at: number; kind: "provoke"; slot: number }
  | { at: number; kind: "death"; slot: number }
  | { at: number; kind: "raise"; slot: number; target: number }
  | { at: number; kind: "revive"; slot: number; hp: number }
  /** The finishing blow: it lands `impact` ms after it starts and takes the boss to 0. */
  | { at: number; kind: "limitBreak"; slot: number; style: LimitStyle; amount: number; impact: number }
  | { at: number; kind: "defeat" }
  | { at: number; kind: "victory" }
  | { at: number; kind: "wipe" }
  | { at: number; kind: "end" };

export interface FightPlan {
  outcome: Outcome;
  events: FightEvent[];
  /** When the last event happens, in ms from the spawn. */
  duration: number;
}

export interface FightOptions {
  /** Forces the outcome; by default the party kills the boss seven times out of ten. */
  outcome?: Outcome;
  /** How many mechanics the boss casts before the end; by default four or five. */
  mechanics?: Mechanic[];
}

/** The stage without the half icon on each side, in px, as the dance has it at full width. */
export const ARENA = { width: 356, height: 186 };

/** Where the boss stands. */
export const BOSS: DancePoint = { x: 50, y: 28 };

/** How close to the boss a party member may stand, in px from its middle. */
export const BOSS_REACH = 52;

/** Battle positions in slot order (T1 T2 H1 H2 M1 M2 R C): tanks in front, melee at the flanks, the rest at the back. */
export const BATTLE: DancePoint[] = [
  { x: 43, y: 64 }, { x: 57, y: 64 },
  { x: 10, y: 90 }, { x: 90, y: 90 },
  { x: 24, y: 30 }, { x: 76, y: 30 },
  { x: 34, y: 94 }, { x: 66, y: 94 },
];

export const CAST_MS = 2400;
export const ENRAGE_MS = 3400;
export const LIMIT_IMPACT_MS = 1100;
const FIRST_MECHANIC_MS = 4200;
const MECHANIC_GAP_MS = 2100;
/** A moving party member does not act for this long. */
const MOVE_MS = 500;
const RAISE_AFTER_MS = 1400;
const RAISE_CAST_MS = 1300;
const LATE_CHANCE = 0.45;
const KILL_CHANCE = 0.7;
/** How far apart two party members end up after a dodge, in px. */
const ROOM = 36;

const round = (value: number) => Math.round(value * 10) / 10;

/** A point of the stage in px of the nominal arena. */
export function toPx(p: DancePoint): { x: number; y: number } {
  return { x: (p.x / 100) * ARENA.width, y: (p.y / 100) * ARENA.height };
}

function fromPx(x: number, y: number): DancePoint {
  return { x: round((x / ARENA.width) * 100), y: round((y / ARENA.height) * 100) };
}

export function distancePx(a: DancePoint, b: DancePoint): number {
  const pa = toPx(a);
  const pb = toPx(b);
  return Math.hypot(pa.x - pb.x, pa.y - pb.y);
}

/** Whether a telegraph covers the point. */
export function inside(shape: Shape, p: DancePoint): boolean {
  const c = toPx(shape);
  const q = toPx(p);
  const d = Math.hypot(q.x - c.x, q.y - c.y);
  switch (shape.type) {
    case "circle":
      return d < shape.r;
    case "donut":
      return d >= shape.r && d < shape.outer;
    case "cone": {
      if (d >= shape.length) {
        return false;
      }
      const angle = (Math.atan2(q.y - c.y, q.x - c.x) * 180) / Math.PI;
      const diff = Math.abs(((angle - shape.angle + 540) % 360) - 180);
      return diff < shape.spread / 2;
    }
    case "line":
      return Math.abs(q.x - c.x) < shape.width / 2 && q.y >= c.y;
  }
}

/** Points where an icon fits: on the stage, off the boss, and clear of the boss bar at the top. */
export function onStage(p: DancePoint): boolean {
  return p.x >= 5 && p.x <= 95 && p.y >= 8 && p.y <= 97
    && !(p.y < 16 && p.x > 20 && p.x < 80)
    && distancePx(p, BOSS) >= BOSS_REACH;
}

export function fightRoleOf(role: number): FightRole {
  // Role in core/Models: Tank, Healer, Melee, Range, Caster
  return (["tank", "healer", "melee", "ranged", "caster"] as FightRole[])[role] || "melee";
}

const between = (random: () => number, min: number, max: number) => min + random() * (max - min);
const whole = (random: () => number, min: number, max: number) => Math.round(between(random, min, max));

function shuffle<T>(items: T[], random: () => number): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/** The boss casts four or five mechanics, opening with a raidwide, and none twice in a row. */
export function pickMechanics(random: () => number = Math.random): Mechanic[] {
  const count = random() < 0.5 ? 4 : 5;
  const rest = shuffle(MECHANICS.filter(m => m !== "raidwide"), random);
  return ["raidwide", ...rest.slice(0, count - 1)];
}

// ---- fixed formations for mechanics the party knows -----------------------------------

/** Out of the big circle round the boss: to the walls and the back. */
const CHARIOT_SPOTS: DancePoint[] = [
  { x: 40, y: 96 }, { x: 60, y: 96 },
  { x: 8, y: 84 }, { x: 92, y: 84 },
  { x: 6, y: 40 }, { x: 94, y: 40 },
  { x: 24, y: 96 }, { x: 76, y: 96 },
];

/** Sides of the stage, out of the breath that sweeps the front. Left four first. */
const CLEAVE_SPOTS: DancePoint[] = [
  { x: 6, y: 16 }, { x: 22, y: 24 }, { x: 6, y: 52 }, { x: 21, y: 60 },
  { x: 94, y: 16 }, { x: 78, y: 24 }, { x: 94, y: 52 }, { x: 79, y: 60 },
];

/** Eight places far enough apart that no spread circle touches another member. */
const SPREAD_SPOTS: DancePoint[] = [
  { x: 6, y: 18 }, { x: 94, y: 18 },
  { x: 24, y: 52 }, { x: 76, y: 52 },
  { x: 6, y: 86 }, { x: 94, y: 86 },
  { x: 37, y: 94 }, { x: 63, y: 94 },
];

/** Under the boss, inside the ring: a huddle on the lower side of the boss. */
function donutSpots(): DancePoint[] {
  const c = toPx(BOSS);
  return Array.from({ length: PARTY_SIZE }, (_, i) => {
    const angle = ((-20 + (220 / (PARTY_SIZE - 1)) * i) * Math.PI) / 180;
    return fromPx(c.x + 56 * Math.cos(angle), c.y + 56 * Math.sin(angle));
  });
}

const STACK_POINT: DancePoint = { x: 50, y: 80 };

function stackSpots(): DancePoint[] {
  const c = toPx(STACK_POINT);
  return Array.from({ length: PARTY_SIZE }, (_, i) => {
    const angle = (2 * Math.PI * i) / PARTY_SIZE;
    return fromPx(c.x + 22 * Math.cos(angle), c.y + 16 * Math.sin(angle));
  });
}

/** Each slot to the free spot nearest to it, in slot order. */
function nearest(from: DancePoint[], spots: DancePoint[]): DancePoint[] {
  const free = [...spots];
  return from.map(p => {
    let best = 0;
    free.forEach((s, i) => {
      if (distancePx(p, s) < distancePx(p, free[best])) {
        best = i;
      }
    });
    return free.splice(best, 1)[0];
  });
}

export interface Layout {
  shapes: Shape[];
  marks: { slot: number; mark: Mark }[];
  /** Where each slot stands when the mechanic goes off; dead ones keep their place. */
  spots: DancePoint[];
}

/**
 * Where the telegraphs go and where the party stands for a mechanic, given where everyone is
 * and who is alive. Every living member's spot is safe; standing still may not be.
 */
export function layout(
  mechanic: Mechanic, pos: DancePoint[], alive: boolean[], tank: number, random: () => number = Math.random,
): Layout {
  const living = pos.map((_, i) => i).filter(i => alive[i]);
  const keep = (spots: DancePoint[]) => spots.map((s, i) => (alive[i] ? s : pos[i]));
  switch (mechanic) {
    case "raidwide":
      return { shapes: [], marks: [], spots: [...pos] };
    case "tankbuster":
      return { shapes: [{ type: "circle", ...pos[tank], r: 26 }], marks: [{ slot: tank, mark: "buster" }], spots: [...pos] };
    case "chariot":
      return { shapes: [{ type: "circle", ...BOSS, r: 112 }], marks: [], spots: keep(CHARIOT_SPOTS) };
    case "donut":
      return { shapes: [{ type: "donut", ...BOSS, r: 74, outer: 420 }], marks: [], spots: keep(donutSpots()) };
    case "cleave": {
      // the left half of the party to the left side, the right half to the right
      const order = [...living].sort((a, b) => pos[a].x - pos[b].x);
      const half = Math.ceil(order.length / 2);
      const spots = [...pos];
      order.forEach((slot, n) => (spots[slot] = n < half ? CLEAVE_SPOTS[n] : CLEAVE_SPOTS[4 + n - half]));
      return { shapes: [{ type: "cone", ...BOSS, angle: 90, spread: 100, length: 420 }], marks: [], spots };
    }
    case "stack": {
      const healers = living.filter(i => i === 2 || i === 3);
      const target = (healers.length ? healers : living)[Math.floor(random() * (healers.length || living.length))];
      return {
        shapes: [{ type: "circle", ...STACK_POINT, r: 46 }],
        marks: target === undefined ? [] : [{ slot: target, mark: "stack" }],
        spots: keep(stackSpots()),
      };
    }
    case "spread": {
      const spots = keep(nearest(pos, SPREAD_SPOTS));
      return {
        shapes: living.map(i => ({ type: "circle" as const, ...spots[i], r: 24 })),
        marks: living.map(slot => ({ slot, mark: "spread" as const })),
        spots,
      };
    }
    case "puddles": {
      const baits = shuffle(living, random).slice(0, 3);
      const shapes: Shape[] = baits.map(i => ({ type: "circle", ...pos[i], r: 30 }));
      return { shapes, marks: [], spots: dodge(pos, alive, shapes, random) };
    }
    case "charge": {
      const shapes: Shape[] = [{ type: "line", ...BOSS, width: 84 }];
      return { shapes, marks: [], spots: dodge(pos, alive, shapes, random) };
    }
  }
}

/** Members in a telegraph step out of it, to a place of their own nearby. */
function dodge(pos: DancePoint[], alive: boolean[], shapes: Shape[], random: () => number): DancePoint[] {
  const clear = (p: DancePoint) => shapes.every(s => !inside(s, p) && !near(s, p));
  const spots = [...pos];
  const moving = pos.map((p, i) => alive[i] && !clear(p));
  moving.forEach((move, slot) => {
    if (!move) {
      return;
    }
    const start = toPx(pos[slot]);
    const candidates: DancePoint[] = [];
    for (const distance of [62, 84, 110]) {
      for (let k = 0; k < 16; k++) {
        const angle = (2 * Math.PI * k) / 16;
        candidates.push(fromPx(start.x + distance * Math.cos(angle), start.y + distance * Math.sin(angle)));
      }
    }
    const ok = shuffle(candidates, random).filter(c =>
      onStage(c) && clear(c) && spots.every((s, other) => other === slot || distancePx(s, c) >= ROOM));
    if (ok.length) {
      // the nearest of the first few, so nobody runs across the stage for nothing
      spots[slot] = ok.slice(0, 6).sort((a, b) => distancePx(a, pos[slot]) - distancePx(b, pos[slot]))[0];
    }
  });
  return spots;
}

/** Inside the telegraph, or so close to its edge that the icon still touches it. */
function near(shape: Shape, p: DancePoint): boolean {
  if (shape.type !== "circle" && shape.type !== "line") {
    return false;
  }
  const grown: Shape = shape.type === "circle" ? { ...shape, r: shape.r + 16 } : { ...shape, width: shape.width + 32 };
  return inside(grown, p);
}

// ---- the fight ---------------------------------------------------------------------

interface Pending {
  at: number;
  run: () => void;
}

class Planner {
  readonly events: FightEvent[] = [];
  private readonly hp: number[];
  private readonly alive: boolean[];
  private readonly pos: DancePoint[];
  private readonly nextAct: number[];
  /** Per slot, until when it moves and does not act. */
  private readonly busyUntil: number[];
  private readonly busyFrom: number[];
  private pending: Pending[] = [];
  private nextAuto = 2600;
  private now = 0;
  private tank = 0;
  private closing = false;
  private telegraphs = 0;
  /** Where the party should stand while a mechanic is up, for members raised in the middle of it. */
  private spots: DancePoint[] | null = null;

  constructor(private readonly roles: FightRole[], private readonly random: () => number) {
    this.hp = roles.map(() => 100);
    this.alive = roles.map(() => true);
    this.pos = roles.map(() => ({ x: 50, y: 70 }));
    this.nextAct = roles.map(() => 2300 + random() * 600);
    this.busyUntil = roles.map(() => 0);
    this.busyFrom = roles.map(() => 0);
    const tanks = this.slotsOf("tank");
    this.tank = tanks.length ? tanks[0] : 0;
  }

  get wiped(): boolean {
    return this.alive.every(a => !a);
  }

  opening(): void {
    this.emit({ at: 0, kind: "spawn" });
    this.emit({ at: 900, kind: "roar" });
    this.roles.forEach((_, slot) => this.move(slot, BATTLE[slot], 1000 + slot * 40));
    this.emit({ at: 1900, kind: "provoke", slot: this.tank });
    this.advanceTo(FIRST_MECHANIC_MS);
  }

  /** The boss casts, the party moves, the mechanic goes off, the party goes back. */
  mechanic(mechanic: Mechanic): void {
    const start = this.now;
    const id = ++this.telegraphs;
    if (!this.alive[this.tank]) {
      // both tanks are down: whoever stands takes the aggro, and the buster
      this.tank = this.alive.findIndex(a => a);
    }
    const plan = layout(mechanic, this.pos, this.alive, this.tank, this.random);
    this.spots = plan.spots;
    this.emit({ at: start, kind: "cast", cast: mechanic, duration: CAST_MS });
    this.emit({ at: start + 150, kind: "telegraph", id, cast: mechanic, shapes: plan.shapes, marks: plan.marks, duration: CAST_MS - 150 });

    // one member may be slow to move and get hit
    const movers = this.alive.map((a, i) => a && !same(plan.spots[i], this.pos[i]));
    const threatened = movers.map((m, i) => m && plan.shapes.some(s => inside(s, this.pos[i])));
    const late = mechanic !== "stack" && mechanic !== "spread" && this.random() < LATE_CHANCE
      ? pickOne(threatened.map((t, i) => (t ? i : -1)).filter(i => i >= 0), this.random)
      : undefined;
    movers.forEach((m, slot) => {
      if (m && slot !== late) {
        this.move(slot, plan.spots[slot], start + 500 + this.random() * 450);
      }
    });
    if (mechanic === "tankbuster") {
      const tank = this.tank;
      this.later(start + 900, () => this.alive[tank] && this.emit({ at: start + 900, kind: "mitigate", slot: tank }));
    }

    const resolveAt = start + CAST_MS;
    this.advanceTo(resolveAt);
    this.emit({ at: resolveAt, kind: "resolve", id, cast: mechanic });
    this.resolve(mechanic, plan, resolveAt);
    this.spots = null;
    if (this.wiped) {
      return;
    }

    // back to the battle positions; the slow one gets there now as well
    this.alive.forEach((a, slot) => {
      if (a && !same(this.pos[slot], BATTLE[slot])) {
        this.move(slot, BATTLE[slot], resolveAt + 450 + this.random() * 300);
      }
    });
    this.advanceTo(resolveAt + MECHANIC_GAP_MS);
  }

  /** The party bursts the boss down: one member's limit break lands the last blow. */
  kill(): void {
    this.advanceTo(this.now + 1200);
    if (this.wiped) {
      return;
    }
    this.closing = true;
    const at = this.now;
    const prefer: FightRole[] = shuffle(["caster", "ranged", "melee"], this.random);
    const slot = [...prefer, "tank", "healer"].map(r => this.slotsOf(r as FightRole).find(s => this.alive[s]))
      .find(s => s !== undefined)!;
    const role = this.roles[slot];
    const style: LimitStyle = role === "caster" ? "meteor" : role === "ranged" || role === "healer" ? "beam" : "strike";
    this.emit({ at, kind: "limitBreak", slot, style, amount: whole(this.random, 680000, 1240000), impact: LIMIT_IMPACT_MS });
    this.emit({ at: at + LIMIT_IMPACT_MS + 350, kind: "defeat" });
    const victory = at + LIMIT_IMPACT_MS + 2300;
    this.emit({ at: victory, kind: "victory" });
    this.reviveAll(victory + 200);
    this.emit({ at: victory + 3400, kind: "end" });
  }

  /** The boss casts its enrage: whoever is left goes down with everyone else. */
  enrage(): void {
    const start = this.now;
    const id = ++this.telegraphs;
    this.emit({ at: start, kind: "cast", cast: "enrage", duration: ENRAGE_MS });
    this.emit({ at: start + 150, kind: "telegraph", id, cast: "enrage", shapes: [], marks: [], duration: ENRAGE_MS - 150 });
    this.advanceTo(start + ENRAGE_MS);
    this.closing = true;
    this.pending = [];
    const at = start + ENRAGE_MS;
    this.emit({ at, kind: "resolve", id, cast: "enrage" });
    this.alive.forEach((a, slot) => {
      if (a) {
        this.hurt(slot, 999, at + 60 + slot * 30);
      }
    });
    this.wipe(at);
  }

  /** Everyone is down: the boss gloats, leaves, and the party gets up again. */
  wipe(at: number): void {
    this.closing = true;
    this.pending = [];
    this.emit({ at: at + 700, kind: "wipe" });
    this.reviveAll(at + 3200);
    this.emit({ at: at + 4400, kind: "end" });
  }

  /** When the party last wiped, if it did: the time of the last death. */
  lastDeath(): number {
    return Math.max(...this.events.filter(e => e.kind === "death").map(e => e.at), this.now);
  }

  private resolve(mechanic: Mechanic, plan: Layout, at: number): void {
    const hit = (min: number, max: number) => this.alive.forEach((a, slot) => {
      if (a && plan.shapes.some(s => inside(s, this.pos[slot]))) {
        this.hurt(slot, whole(this.random, min, max), at + 40);
      }
    });
    switch (mechanic) {
      case "raidwide": {
        this.alive.forEach((a, slot) => a && this.hurt(slot, whole(this.random, 30, 44), at + 40));
        const healer = this.slotsOf("healer").find(s => this.alive[s]);
        if (healer !== undefined) {
          this.later(at + 750, () => this.aoeHeal(healer, at + 750));
        }
        return;
      }
      case "tankbuster":
        // now and then the buster lands as a critical hit through the cooldowns
        if (this.alive[this.tank]) {
          this.hurt(this.tank, this.random() < 0.12 ? 140 : whole(this.random, 42, 62), at + 40);
        }
        return;
      case "stack": {
        const inStack = this.alive.filter((a, slot) => a && plan.shapes.some(s => inside(s, this.pos[slot]))).length;
        const share = Math.round(200 / Math.max(inStack, 1));
        hit(share, share + 8);
        return;
      }
      case "spread":
        // only a circle that is not one's own hurts
        this.alive.forEach((a, slot) => {
          if (a && plan.shapes.some(s => inside(s, this.pos[slot]) && !same(s, plan.spots[slot]))) {
            this.hurt(slot, whole(this.random, 60, 90), at + 40);
          }
        });
        return;
      case "puddles":
        return hit(70, 105);
      default:
        return hit(85, 125);
    }
  }

  /** Runs the party, the boss's auto-attacks and the raises up to the given time, in time order. */
  private advanceTo(to: number): void {
    for (;;) {
      const next = this.nextStep();
      if (!next || next.at >= to) {
        break;
      }
      this.now = next.at;
      next.run();
      if (this.wiped) {
        return;
      }
    }
    this.now = Math.max(this.now, to);
  }

  /** The earliest thing that happens next: a pending raise, the boss's auto-attack or a party action. */
  private nextStep(): Pending | null {
    let best: Pending | null = null;
    for (const p of this.pending) {
      if (!best || p.at < best.at) {
        best = {
          at: p.at,
          run: () => {
            this.pending = this.pending.filter(q => q !== p);
            p.run();
          },
        };
      }
    }
    if (!this.closing && (!best || this.nextAuto < best.at)) {
      const at = this.nextAuto;
      best = { at, run: () => this.autoAttack(at) };
    }
    for (let slot = 0; slot < this.nextAct.length; slot++) {
      const at = this.nextAct[slot];
      if (this.alive[slot] && (!best || at < best.at)) {
        best = { at, run: () => this.act(slot, at) };
      }
    }
    return best;
  }

  private act(slot: number, at: number): void {
    if (at >= this.busyFrom[slot] && at < this.busyUntil[slot]) {
      this.nextAct[slot] = this.busyUntil[slot] + this.random() * 200;
      return;
    }
    const role = this.roles[slot];
    const [min, max] = INTERVALS[role];
    this.nextAct[slot] = at + between(this.random, min, max);
    if (role === "healer") {
      const hurt = this.alive.map((a, i) => (a ? i : -1)).filter(i => i >= 0 && this.hp[i] < 72)
        .sort((a, b) => this.hp[a] - this.hp[b]);
      if (hurt.length) {
        const target = hurt[0];
        const amount = Math.min(100 - this.hp[target], whole(this.random, 28, 42));
        this.hp[target] += amount;
        this.emit({ at, kind: "heal", slot, target, amount, hp: this.hp[target] });
        return;
      }
    }
    const [low, high] = DAMAGE[role];
    const crit = this.random() < 0.22;
    const amount = Math.round(between(this.random, low, high) * (crit ? 1.6 : 1));
    this.emit({ at, kind: "attack", slot, ability: ABILITY[role], amount, crit, hp: 1 });
  }

  private aoeHeal(slot: number, at: number): void {
    if (!this.alive[slot]) {
      return;
    }
    const heals = this.alive.map((a, target) => ({ a, target })).filter(x => x.a).map(({ target }) => {
      const amount = Math.min(100 - this.hp[target], whole(this.random, 26, 36));
      this.hp[target] += amount;
      return { target, amount, hp: this.hp[target] };
    });
    this.emit({ at, kind: "aoeHeal", slot, heals });
    this.nextAct[slot] = Math.max(this.nextAct[slot], at + 900);
  }

  private autoAttack(at: number): void {
    this.nextAuto = at + between(this.random, 2200, 2800);
    const target = this.alive[this.tank] ? this.tank : this.alive.findIndex(a => a);
    if (target < 0) {
      return;
    }
    const amount = whole(this.random, 6, 12);
    this.hp[target] = Math.max(0, this.hp[target] - amount);
    this.emit({ at, kind: "autoAttack", target, amount, hp: this.hp[target] });
    if (this.hp[target] === 0) {
      this.die(target, at + 40);
    }
  }

  private hurt(slot: number, amount: number, at: number): void {
    if (!this.alive[slot]) {
      return;
    }
    this.hp[slot] = Math.max(0, this.hp[slot] - amount);
    this.emit({ at, kind: "hurt", slot, amount, hp: this.hp[slot] });
    if (this.hp[slot] === 0) {
      this.die(slot, at + 60);
    }
  }

  private die(slot: number, at: number): void {
    this.alive[slot] = false;
    this.emit({ at, kind: "death", slot });
    if (slot === this.tank) {
      const other = this.slotsOf("tank").find(s => this.alive[s]);
      if (other !== undefined) {
        this.tank = other;
        this.later(at + 500, () => this.alive[other] && this.emit({ at: at + 500, kind: "provoke", slot: other }));
      }
    }
    this.later(at + RAISE_AFTER_MS, () => this.raise(slot, at + RAISE_AFTER_MS));
  }

  /** A living healer who is free raises the fallen member; with no healer, they stay down. */
  private raise(target: number, at: number): void {
    if (this.closing || this.alive[target]) {
      return;
    }
    const healer = this.slotsOf("healer").find(s => this.alive[s] && !(at >= this.busyFrom[s] && at < this.busyUntil[s]));
    if (healer === undefined) {
      return;
    }
    this.emit({ at, kind: "raise", slot: healer, target });
    this.busyFrom[healer] = at;
    this.busyUntil[healer] = at + RAISE_CAST_MS;
    this.later(at + RAISE_CAST_MS, () => {
      if (this.closing || !this.alive[healer]) {
        return;
      }
      this.alive[target] = true;
      this.hp[target] = 35;
      this.emit({ at: at + RAISE_CAST_MS, kind: "revive", slot: target, hp: 35 });
      this.nextAct[target] = at + RAISE_CAST_MS + 600;
      const spot = this.spots ? this.spots[target] : BATTLE[target];
      this.move(target, spot, at + RAISE_CAST_MS + 250);
    });
  }

  private reviveAll(at: number): void {
    this.alive.forEach((a, slot) => {
      if (!a) {
        this.emit({ at: at + slot * 90, kind: "revive", slot, hp: 100 });
      }
    });
  }

  private move(slot: number, to: DancePoint, at: number): void {
    this.pos[slot] = to;
    this.busyFrom[slot] = at;
    this.busyUntil[slot] = at + MOVE_MS;
    this.emit({ at: Math.round(at), kind: "move", slot, to });
  }

  private later(at: number, run: () => void): void {
    this.pending.push({ at, run });
  }

  private slotsOf(role: FightRole): number[] {
    return this.roles.map((r, i) => (r === role ? i : -1)).filter(i => i >= 0);
  }

  private emit(event: FightEvent): void {
    this.events.push({ ...event, at: Math.round(event.at) });
  }
}

const INTERVALS: Record<FightRole, [number, number]> = {
  tank: [1100, 1600], healer: [1200, 1700], melee: [800, 1200], ranged: [900, 1300], caster: [1300, 1900],
};

const DAMAGE: Record<FightRole, [number, number]> = {
  tank: [3000, 8000], healer: [5000, 9000], melee: [9000, 18000], ranged: [7000, 14000], caster: [10000, 20000],
};

const ABILITY: Record<FightRole, Ability> = {
  tank: "slash", healer: "glare", melee: "strike", ranged: "arrow", caster: "spell",
};

function same(a: DancePoint, b: DancePoint): boolean {
  return a.x === b.x && a.y === b.y;
}

function pickOne<T>(items: T[], random: () => number): T | undefined {
  return items.length ? items[Math.floor(random() * items.length)] : undefined;
}

/**
 * Plays a fight out for a party (one role per slot) and returns it as a script. The boss's HP
 * follows the party's damage, scaled so that it ends at zero on a kill and a little above it on a wipe.
 */
export function planFight(roles: FightRole[], random: () => number = Math.random, options: FightOptions = {}): FightPlan {
  const planner = new Planner(roles, random);
  const planned = options.outcome || (random() < KILL_CHANCE ? "kill" : "wipe");
  planner.opening();
  for (const mechanic of options.mechanics || pickMechanics(random)) {
    if (planner.wiped) {
      break;
    }
    planner.mechanic(mechanic);
  }
  let outcome: Outcome = planned;
  if (planner.wiped) {
    outcome = "wipe";
    planner.wipe(planner.lastDeath());
  } else if (planned === "kill") {
    planner.kill();
    if (planner.wiped) {
      outcome = "wipe";
      planner.wipe(planner.lastDeath());
    }
  } else {
    planner.enrage();
  }

  const events = planner.events
    .map((e, i) => ({ e, i }))
    .sort((a, b) => a.e.at - b.e.at || a.i - b.i)
    .map(x => x.e);
  const cut = events.findIndex(e => e.kind === "end");
  const script = cut >= 0 ? events.slice(0, cut + 1) : events;
  scaleBossHp(script, outcome, random);
  return { outcome, events: script, duration: script[script.length - 1].at };
}

/** Sets the boss's HP after each hit: the party's damage brings it down to what the limit break or the enrage leaves. */
function scaleBossHp(events: FightEvent[], outcome: Outcome, random: () => number): void {
  const attacks = events.filter((e): e is Extract<FightEvent, { kind: "attack" }> => e.kind === "attack");
  const total = attacks.reduce((sum, a) => sum + a.amount, 0) || 1;
  // a kill leaves a slice for the limit break; a wipe leaves the boss on a sliver
  const left = outcome === "kill" ? between(random, 0.12, 0.2) : between(random, 0.03, 0.12);
  let dealt = 0;
  attacks.forEach(a => {
    dealt += a.amount;
    a.hp = Math.max(left, 1 - (dealt / total) * (1 - left));
  });
}
