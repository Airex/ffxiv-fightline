/**
 * Plays a fight script (see bossFight.model) on the dance stage: the boss, its telegraphs, the
 * party's attacks and heals, numbers, shakes and flashes. Effects are short-lived elements made
 * through the host, so the component's styles reach them, and animated with the Web Animations
 * API; where that is missing (tests), they only appear and go.
 */
import { ARENA, BOSS, BossCast, FightEvent, LimitStyle, Shape } from "./bossFight.model";
import { DancePoint } from "./jobDance.model";

/** The elements of the stage the fight draws on. */
export interface FightView {
  stage: HTMLElement;
  dancers: HTMLElement[];
  boss: HTMLElement;
  bossBody: HTMLElement;
  bossHp: HTMLElement;
  bossLag: HTMLElement;
  bossPercent: HTMLElement;
  castBar: HTMLElement;
  castName: HTMLElement;
  castFill: HTMLElement;
  /** Telegraphs, under the party; clipped and faded at the edges of the stage. */
  floor: HTMLElement;
  /** Effects, over everything. */
  fx: HTMLElement;
}

export interface FightHost {
  /** An element the component's styles apply to, added to the parent. */
  make(parent: HTMLElement, className: string, text?: string): HTMLElement;
  /** A text of the fight, by its key under home.raid. */
  text(key: string): string;
  format(value: number): string;
}

/** Half an icon: the dancers' frame is inset by it on each side of the stage. */
const INSET = 22;

type Point = { x: number; y: number };

const SHAKE: Partial<Record<BossCast | "roar" | "limit", number>> = {
  raidwide: 7, tankbuster: 4, chariot: 6, donut: 6, charge: 6, puddles: 5, stack: 4, enrage: 12, roar: 6, limit: 12,
};

export class FightPlayer {
  private readonly timers = new Set<ReturnType<typeof setTimeout>>();
  private readonly telegraphs = new Map<number, HTMLElement[]>();
  private readonly dead = new Set<number>();
  private castAnimation: Animation | null = null;
  /** The boss's HP as the bar shows it: a slow spell may land after a later, quicker hit. */
  private shownHp = 1;
  private done: (() => void) | null = null;

  constructor(private readonly view: FightView, private readonly host: FightHost) {}

  /** Plays the script; `done` is called after its last event, or when the fight is stopped. */
  play(events: FightEvent[], done: () => void): void {
    this.done = done;
    events.forEach(e => this.later(e.at, () => this.run(e)));
  }

  /** Ends the fight at once and leaves the stage as the dance had it. */
  stop(): void {
    this.timers.forEach(t => clearTimeout(t));
    this.timers.clear();
    this.cleanUp();
    const done = this.done;
    this.done = null;
    done?.();
  }

  private run(e: FightEvent): void {
    switch (e.kind) {
      case "spawn": return this.spawn();
      case "roar": return this.roar();
      case "move": return this.move(e.slot, e.to);
      case "attack": return this.attack(e.slot, e.ability, e.amount, e.crit, e.hp);
      case "heal": return this.heal(e.slot, e.target, e.amount, e.hp);
      case "aoeHeal": return this.aoeHeal(e.slot, e.heals);
      case "autoAttack": return this.autoAttack(e.target, e.amount, e.hp);
      case "cast": return this.cast(e.cast, e.duration);
      case "telegraph": return this.telegraph(e.id, e.cast, e.shapes, e.marks, e.duration);
      case "resolve": return this.resolve(e.id, e.cast);
      case "hurt": return this.hurt(e.slot, e.amount, e.hp);
      case "mitigate": return void this.onDancer(e.slot, "shield", 1900);
      case "provoke": return this.provoke(e.slot);
      case "death": return this.death(e.slot);
      case "raise": return this.raise(e.slot, e.target);
      case "revive": return this.revive(e.slot, e.hp);
      case "limitBreak": return this.limitBreak(e.slot, e.style, e.amount, e.impact);
      case "defeat": return this.defeat();
      case "victory": return this.victory();
      case "wipe": return this.wipe();
      case "end": return this.stop();
    }
  }

  // ---- the boss ------------------------------------------------------------------------

  private spawn(): void {
    const { stage, boss } = this.view;
    stage.dataset.fight = "on";
    stage.dataset.move = "fight";
    boss.style.setProperty("--bx", BOSS.x + "%");
    boss.style.setProperty("--by", BOSS.y + "%");
    boss.classList.remove("gone", "dying", "laughing");
    this.bossHp(1, true);
    const c = this.bossPoint();
    const portal = this.fx("portal", c);
    this.animate(portal, [
      { transform: "translate(-50%, -50%) scale(0) rotate(0)", opacity: 0 },
      { transform: "translate(-50%, -50%) scale(1.5) rotate(200deg)", opacity: 1, offset: 0.45 },
      { transform: "translate(-50%, -50%) scale(0.4) rotate(420deg)", opacity: 0 },
    ], 1400, true);
    this.veil("dark", 1600, 0.45);
    this.later(500, () => this.shake(5, 450));
  }

  private roar(): void {
    this.animate(this.view.bossBody, [
      { transform: "translate(-50%, -50%) scale(1)" },
      { transform: "translate(-50%, -50%) scale(1.28)", offset: 0.3 },
      { transform: "translate(-50%, -50%) scale(1)" },
    ], 700);
    this.ring(this.bossPoint(), "roar", 160, 800);
    this.shake(SHAKE.roar!, 600);
  }

  private cast(cast: BossCast, duration: number): void {
    const { castBar, castName, castFill, boss } = this.view;
    castName.textContent = this.host.text(cast);
    castBar.classList.toggle("enrage", cast === "enrage");
    castBar.classList.add("on");
    boss.classList.add("casting");
    this.castAnimation?.cancel();
    this.castAnimation = this.animate(castFill, [{ transform: "scaleX(0)" }, { transform: "scaleX(1)" }], duration, false, "linear");
    if (cast === "enrage") {
      this.view.stage.classList.add("enraging");
    }
  }

  private endCast(): void {
    this.view.castBar.classList.remove("on");
    this.view.boss.classList.remove("casting");
  }

  private bossHp(hp: number, reset = false): void {
    if (!reset && hp >= this.shownHp) {
      return;
    }
    this.shownHp = hp;
    const width = Math.max(0, Math.min(1, hp)) * 100;
    this.view.bossHp.style.width = width + "%";
    this.view.bossLag.style.width = width + "%";
    this.view.bossPercent.textContent = width.toFixed(1) + "%";
  }

  private flinch(): void {
    this.animate(this.view.bossBody, [
      { filter: "brightness(1.9) saturate(1.4)", transform: "translate(-50%, -50%) translateX(2px)" },
      { filter: "none", transform: "translate(-50%, -50%)" },
    ], 180);
  }

  private defeat(): void {
    const { boss, bossBody } = this.view;
    this.endCast();
    boss.classList.add("dying");
    this.bossHp(0);
    this.animate(bossBody, [
      { transform: "translate(-50%, -50%)", filter: "brightness(1)" },
      { transform: "translate(-50%, -50%) translateX(-4px) scale(1.05)", filter: "brightness(3)", offset: 0.2 },
      { transform: "translate(-50%, -50%) translateX(4px) scale(1.1)", filter: "brightness(1.4)", offset: 0.4 },
      { transform: "translate(-50%, -50%) translateX(-4px) scale(1.15)", filter: "brightness(3.5)", offset: 0.6 },
      { transform: "translate(-50%, -50%) scale(1.3)", filter: "brightness(5)" },
    ], 900);
    this.later(900, () => {
      const c = this.bossPoint();
      boss.classList.add("gone");
      this.flash("white", 500);
      this.shake(10, 700);
      this.ring(c, "gold", 260, 900);
      this.ring(c, "white", 180, 700);
      for (let i = 0; i < 16; i++) {
        const angle = (Math.PI * 2 * i) / 16 + Math.random() * 0.3;
        const distance = 70 + Math.random() * 90;
        const shard = this.fx("shard", c);
        this.animate(shard, [
          { transform: "translate(-50%, -50%) rotate(0) scale(1)", opacity: 1 },
          {
            transform: `translate(calc(-50% + ${Math.cos(angle) * distance}px), calc(-50% + ${Math.sin(angle) * distance}px)) rotate(${400 + Math.random() * 400}deg) scale(0.3)`,
            opacity: 0,
          },
        ], 900 + Math.random() * 400, true, "cubic-bezier(0.1, 0.8, 0.3, 1)");
      }
    });
  }

  private wipe(): void {
    const { boss, bossBody } = this.view;
    this.endCast();
    this.view.stage.classList.remove("enraging");
    boss.classList.add("laughing");
    this.animate(bossBody, [
      { transform: "translate(-50%, -50%) scale(1)" },
      { transform: "translate(-50%, -50%) scale(1.15, 0.9)", offset: 0.15 },
      { transform: "translate(-50%, -50%) scale(0.95, 1.12)", offset: 0.3 },
      { transform: "translate(-50%, -50%) scale(1.15, 0.9)", offset: 0.45 },
      { transform: "translate(-50%, -50%) scale(0.95, 1.12)", offset: 0.6 },
      { transform: "translate(-50%, -50%) scale(1)" },
    ], 1300);
    this.banner("wipe", "wipe");
    this.later(1700, () => {
      boss.classList.add("gone");
      this.ring(this.bossPoint(), "dark", 120, 700);
    });
  }

  private victory(): void {
    this.view.stage.dataset.move = "cheer";
    this.banner("victory", "victory");
    const width = this.view.fx.clientWidth || 400;
    const colors = ["#ffd166", "#ef476f", "#06d6a0", "#4cc9f0", "#f72585", "#ffffff"];
    for (let i = 0; i < 36; i++) {
      const bit = this.fx("confetti", { x: Math.random() * width, y: -10 });
      bit.style.background = colors[i % colors.length];
      const drift = (Math.random() - 0.5) * 80;
      this.animate(bit, [
        { transform: "translate(0, 0) rotate(0)", opacity: 1 },
        { transform: `translate(${drift}px, ${200 + Math.random() * 60}px) rotate(${360 + Math.random() * 720}deg)`, opacity: 0 },
      ], 1600 + Math.random() * 1200, true, "cubic-bezier(0.3, 0.5, 0.6, 1)", Math.random() * 600);
    }
  }

  // ---- telegraphs ----------------------------------------------------------------------

  private telegraph(id: number, cast: BossCast, shapes: Shape[], marks: { slot: number; mark: string }[], duration: number): void {
    const made: HTMLElement[] = [];
    const scale = this.scale();
    shapes.forEach(shape => {
      const el = this.host.make(this.view.floor, "tele " + shape.type);
      const c = this.toStage(shape);
      el.style.left = c.x + "px";
      el.style.top = c.y + "px";
      el.style.setProperty("--dur", duration + "ms");
      switch (shape.type) {
        case "circle":
          el.style.width = el.style.height = shape.r * 2 * scale + "px";
          break;
        case "donut":
          el.style.width = el.style.height = shape.outer * 2 * scale + "px";
          el.style.setProperty("--hole", shape.r * scale + "px");
          break;
        case "cone":
          el.style.width = el.style.height = shape.length * 2 * scale + "px";
          el.style.setProperty("--from", shape.angle - shape.spread / 2 + 90 + "deg");
          el.style.setProperty("--spread", shape.spread + "deg");
          break;
        case "line":
          el.style.width = shape.width * scale + "px";
          break;
      }
      this.animate(el, [{ opacity: 0 }, { opacity: 1 }], 250);
      made.push(el);
    });
    marks.forEach(({ slot, mark }) => {
      const dancer = this.view.dancers[slot];
      if (dancer) {
        made.push(this.host.make(dancer, "mark " + mark));
      }
    });
    if (cast === "enrage") {
      made.push(this.veil("enrage", duration + 400, 0.5));
    }
    if (cast === "puddles") {
      // the meteors fall to land as the telegraphs go off
      this.later(duration - 420, () => shapes.forEach((shape, i) => this.later(i * 40, () => this.meteor(this.toStage(shape)))));
    }
    this.telegraphs.set(id, made);
  }

  private resolve(id: number, cast: BossCast): void {
    this.endCast();
    (this.telegraphs.get(id) || []).forEach(el => {
      if (el.classList.contains("tele")) {
        el.classList.add("boom");
        this.animate(el, [{ opacity: 1, filter: "brightness(1.8)" }, { opacity: 0, filter: "brightness(1)" }], 420);
        this.later(420, () => el.remove());
      } else {
        el.remove();
      }
    });
    this.telegraphs.delete(id);
    const shake = SHAKE[cast];
    if (shake) {
      this.shake(shake, cast === "enrage" ? 900 : 450);
    }
    const c = this.bossPoint();
    switch (cast) {
      case "raidwide":
        this.flash("red", 450);
        this.ring(c, "red", 320, 700);
        break;
      case "chariot":
      case "donut":
        this.ring(c, "fire", cast === "chariot" ? 160 : 240, 600);
        break;
      case "charge":
        this.animate(this.view.bossBody, [
          { transform: "translate(-50%, -50%)" },
          { transform: "translate(-50%, calc(-50% + 110px)) scale(1.1)", offset: 0.35 },
          { transform: "translate(-50%, calc(-50% + 110px)) scale(1.1)", offset: 0.5 },
          { transform: "translate(-50%, -50%)" },
        ], 750, false, "cubic-bezier(0.5, 0, 0.3, 1)");
        break;
      case "enrage":
        this.view.stage.classList.remove("enraging");
        this.flash("white", 900);
        this.ring(c, "red", 400, 1000);
        break;
    }
  }

  private meteor(at: Point): void {
    const rock = this.fx("meteor", { x: at.x + 60, y: at.y - 140 });
    this.animate(rock, [
      { transform: "translate(-50%, -50%) scale(0.6)", opacity: 0.2 },
      { transform: "translate(calc(-50% - 60px), calc(-50% + 140px)) scale(1.1)", opacity: 1 },
    ], 420, true, "cubic-bezier(0.5, 0, 1, 1)");
    this.later(420, () => this.ring(at, "fire", 70, 500));
  }

  // ---- the party -----------------------------------------------------------------------

  private move(slot: number, to: DancePoint): void {
    const dancer = this.view.dancers[slot];
    if (!dancer || this.dead.has(slot)) {
      return;
    }
    dancer.style.setProperty("--x", to.x + "%");
    dancer.style.setProperty("--y", to.y + "%");
  }

  private attack(slot: number, ability: string, amount: number, crit: boolean, hp: number): void {
    const from = this.slotPoint(slot);
    const to = this.bossPoint(14);
    const land = () => {
      // numbers rise beside the boss, on the side the hit came from, not over its face
      const side = from.x < to.x ? -1 : 1;
      const at = { x: to.x + side * (34 + Math.random() * 18), y: to.y - 14 + Math.random() * 16 };
      this.number(at, this.host.format(amount) + (crit ? "!" : ""), crit ? "crit" : "dmg");
      this.flinch();
      this.bossHp(hp);
    };
    switch (ability) {
      case "slash":
      case "strike":
        this.lunge(slot, to);
        this.later(110, () => {
          this.slash(to, ability === "strike" ? 2 : 1);
          land();
        });
        return;
      case "arrow":
        return this.shoot("arrow", from, to, 260, land);
      case "spell":
        return this.shoot("orb fire", from, to, 440, () => {
          this.ring(to, "fire", 46, 380);
          land();
        });
      case "glare":
        return this.shoot("orb holy", from, to, 320, land);
    }
  }

  private heal(slot: number, target: number, amount: number, hp: number): void {
    const to = this.slotPoint(target);
    this.shoot("orb heal", this.slotPoint(slot), to, 380, () => {
      this.sparkle(target);
      this.number(to, "+" + this.host.format(amount * 1000 + Math.round(Math.random() * 999)), "heal");
      this.partyHp(target, hp);
    });
  }

  private aoeHeal(slot: number, heals: { target: number; amount: number; hp: number }[]): void {
    this.ring(this.slotPoint(slot), "heal", 260, 800);
    heals.forEach(({ target, amount, hp }) => this.later(220, () => {
      this.sparkle(target);
      this.number(this.slotPoint(target), "+" + this.host.format(amount * 1000 + Math.round(Math.random() * 999)), "heal");
      this.partyHp(target, hp);
    }));
  }

  private autoAttack(target: number, amount: number, hp: number): void {
    const to = this.slotPoint(target);
    this.lungeBoss(to);
    this.later(120, () => {
      this.slash(to, 1, "claw");
      this.struck(target);
      this.number(to, this.host.format(amount * 1000 + Math.round(Math.random() * 999)), "hurt");
      this.partyHp(target, hp);
    });
  }

  private hurt(slot: number, amount: number, hp: number): void {
    const at = this.slotPoint(slot);
    this.struck(slot);
    this.number(at, this.host.format(amount * 1000 + Math.round(Math.random() * 999)), amount >= 80 ? "hurt big" : "hurt");
    this.partyHp(slot, hp);
  }

  private provoke(slot: number): void {
    this.onDancer(slot, "provoke", 900);
    this.lunge(slot, this.bossPoint());
  }

  private death(slot: number): void {
    const dancer = this.view.dancers[slot];
    this.dead.add(slot);
    this.partyHp(slot, 0);
    dancer?.classList.add("dead");
    const soul = this.fx("soul", this.slotPoint(slot));
    this.animate(soul, [
      { transform: "translate(-50%, -50%) scale(0.6)", opacity: 0 },
      { transform: "translate(-50%, calc(-50% - 10px)) scale(1)", opacity: 0.9, offset: 0.25 },
      { transform: "translate(-50%, calc(-50% - 46px)) scale(1.2)", opacity: 0 },
    ], 1300, true, "ease-out");
  }

  private raise(slot: number, target: number): void {
    this.onDancer(slot, "casting", 1300);
    this.later(700, () => {
      const beam = this.fx("raise-beam", this.slotPoint(target));
      this.animate(beam, [
        { transform: "translate(-50%, -100%) scaleX(0.2)", opacity: 0 },
        { transform: "translate(-50%, -100%) scaleX(1)", opacity: 1, offset: 0.4 },
        { transform: "translate(-50%, -100%) scaleX(0.6)", opacity: 0 },
      ], 900, true);
    });
  }

  private revive(slot: number, hp: number): void {
    const dancer = this.view.dancers[slot];
    this.dead.delete(slot);
    this.partyHp(slot, hp);
    if (!dancer) {
      return;
    }
    dancer.classList.remove("dead");
    dancer.classList.remove("swap-in");
    void dancer.offsetWidth;
    dancer.classList.add("swap-in");
    this.later(650, () => dancer.classList.remove("swap-in"));
    this.sparkle(slot);
  }

  private limitBreak(slot: number, style: LimitStyle, amount: number, impact: number): void {
    const dancer = this.view.dancers[slot];
    this.veil("dark", impact + 700, 0.55);
    this.banner("limitBreak", "limit");
    this.onDancer(slot, "limit-aura", impact + 200);
    const target = this.bossPoint();
    switch (style) {
      case "meteor": {
        this.later(impact - 600, () => {
          const rock = this.fx("meteor huge", { x: target.x - 160, y: target.y - 160 });
          this.animate(rock, [
            { transform: "translate(-50%, -50%) scale(0.5) rotate(0)", opacity: 0.3 },
            { transform: "translate(calc(-50% + 160px), calc(-50% + 160px)) scale(1.3) rotate(240deg)", opacity: 1 },
          ], 600, true, "cubic-bezier(0.55, 0, 1, 0.6)");
        });
        break;
      }
      case "beam": {
        this.later(impact - 450, () => {
          const from = this.slotPoint(slot);
          const length = Math.hypot(target.x - from.x, target.y - from.y);
          const angle = (Math.atan2(target.y - from.y, target.x - from.x) * 180) / Math.PI;
          const beam = this.fx("lb-beam", from);
          beam.style.width = length + "px";
          beam.style.transform = `translateY(-50%) rotate(${angle}deg)`;
          this.animate(beam, [
            { transform: `translateY(-50%) rotate(${angle}deg) scale(0, 0.3)`, opacity: 1 },
            { transform: `translateY(-50%) rotate(${angle}deg) scale(1, 1)`, opacity: 1, offset: 0.25 },
            { transform: `translateY(-50%) rotate(${angle}deg) scale(1, 1.4)`, opacity: 1, offset: 0.75 },
            { transform: `translateY(-50%) rotate(${angle}deg) scale(1, 0)`, opacity: 0 },
          ], 800, true);
        });
        break;
      }
      case "strike": {
        if (dancer) {
          const x = dancer.style.getPropertyValue("--x");
          const y = dancer.style.getPropertyValue("--y");
          this.later(impact - 450, () => this.move(slot, { x: BOSS.x, y: BOSS.y + 34 }));
          this.later(impact - 60, () => this.slash(target, 3, "slash huge"));
          this.later(impact + 700, () => {
            dancer.style.setProperty("--x", x);
            dancer.style.setProperty("--y", y);
          });
        }
        break;
      }
    }
    this.later(impact, () => {
      this.flash("white", 600);
      this.shake(SHAKE.limit!, 900);
      this.ring(target, "gold", 280, 900);
      this.ring(target, "white", 200, 700);
      this.number(this.bossPoint(30), this.host.format(amount) + "!!", "limit");
      this.bossHp(0);
    });
  }

  private partyHp(slot: number, hp: number): void {
    const dancer = this.view.dancers[slot];
    if (dancer) {
      dancer.style.setProperty("--hp", String(Math.max(0, Math.min(100, hp)) / 100));
      dancer.classList.toggle("low", hp > 0 && hp < 35);
    }
  }

  // ---- effects -------------------------------------------------------------------------

  /** The icon jumps a little towards the point and back. */
  private lunge(slot: number, to: Point): void {
    const icon = this.icon(slot);
    if (!icon || this.dead.has(slot)) {
      return;
    }
    const from = this.slotPoint(slot);
    const length = Math.hypot(to.x - from.x, to.y - from.y) || 1;
    const dx = ((to.x - from.x) / length) * 12;
    const dy = ((to.y - from.y) / length) * 12;
    this.animate(icon, [
      { transform: "none" },
      { transform: `translate(${dx}px, ${dy}px) scale(1.12)`, offset: 0.4 },
      { transform: "none" },
    ], 280, false, "ease-out");
  }

  private lungeBoss(to: Point): void {
    const from = this.bossPoint();
    const length = Math.hypot(to.x - from.x, to.y - from.y) || 1;
    const dx = ((to.x - from.x) / length) * 10;
    const dy = ((to.y - from.y) / length) * 10;
    this.animate(this.view.bossBody, [
      { transform: "translate(-50%, -50%)" },
      { transform: `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px)) scale(1.06)`, offset: 0.4 },
      { transform: "translate(-50%, -50%)" },
    ], 300);
  }

  private struck(slot: number): void {
    const icon = this.icon(slot);
    if (icon && !this.dead.has(slot)) {
      this.animate(icon, [
        { transform: "translateX(-4px)", filter: "brightness(2) sepia(1) hue-rotate(-50deg) saturate(5)" },
        { transform: "translateX(3px)", offset: 0.4 },
        { transform: "none", filter: "none" },
      ], 300);
    }
  }

  private slash(at: Point, count: number, kind = "slash"): void {
    for (let i = 0; i < count; i++) {
      const angle = -50 + Math.random() * 100 + i * 70;
      const el = this.fx(kind, at);
      this.animate(el, [
        { transform: `translate(-50%, -50%) rotate(${angle}deg) scaleX(0)`, opacity: 1 },
        { transform: `translate(-50%, -50%) rotate(${angle}deg) scaleX(1)`, opacity: 1, offset: 0.5 },
        { transform: `translate(-50%, -50%) rotate(${angle}deg) scaleX(1.1)`, opacity: 0 },
      ], 300, true, "ease-out", i * 70);
    }
  }

  private shoot(kind: string, from: Point, to: Point, duration: number, land: () => void): void {
    const el = this.fx("shot " + kind, from);
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    const angle = (Math.atan2(dy, dx) * 180) / Math.PI;
    this.animate(el, [
      { transform: `translate(-50%, -50%) rotate(${angle}deg)` },
      { transform: `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px)) rotate(${angle}deg)` },
    ], duration, true, kind.includes("fire") ? "cubic-bezier(0.5, 0, 0.9, 0.6)" : "linear");
    this.later(duration, land);
  }

  private sparkle(slot: number): void {
    const at = this.slotPoint(slot);
    for (let i = 0; i < 5; i++) {
      const el = this.fx("sparkle", { x: at.x + (Math.random() - 0.5) * 30, y: at.y + (Math.random() - 0.2) * 20 });
      this.animate(el, [
        { transform: "translate(-50%, -50%) scale(0)", opacity: 1 },
        { transform: "translate(-50%, calc(-50% - 26px)) scale(1)", opacity: 0 },
      ], 700, true, "ease-out", i * 60);
    }
  }

  private number(at: Point, text: string, kind: string): void {
    const el = this.fx("num " + kind, { x: at.x + (Math.random() - 0.5) * 26, y: at.y - 10 });
    el.textContent = text;
    const big = kind.includes("limit");
    this.animate(el, [
      { transform: `translate(-50%, -50%) scale(${big ? 0.3 : 0.6})`, opacity: 0 },
      { transform: `translate(-50%, calc(-50% - 8px)) scale(${big ? 1.4 : 1.15})`, opacity: 1, offset: 0.2 },
      { transform: `translate(-50%, calc(-50% - ${big ? 26 : 22}px)) scale(1)`, opacity: 0 },
    ], big ? 1800 : 900, true, "ease-out");
  }

  private ring(at: Point, kind: string, size: number, duration: number): void {
    const el = this.fx("ring " + kind, at);
    el.style.width = el.style.height = size + "px";
    this.animate(el, [
      { transform: "translate(-50%, -50%) scale(0.1)", opacity: 1 },
      { transform: "translate(-50%, -50%) scale(1)", opacity: 0 },
    ], duration, true, "cubic-bezier(0.2, 0.7, 0.3, 1)");
  }

  private flash(kind: string, duration: number): void {
    const el = this.host.make(this.view.fx, "flash " + kind);
    this.animate(el, [{ opacity: 0.85 }, { opacity: 0 }], duration, true, "ease-out");
  }

  private veil(kind: string, duration: number, opacity: number): HTMLElement {
    const el = this.host.make(this.view.fx, "veil " + kind);
    this.animate(el, [
      { opacity: 0 }, { opacity, offset: 0.15 }, { opacity, offset: 0.8 }, { opacity: 0 },
    ], duration, true);
    return el;
  }

  private banner(key: string, kind: string): void {
    const el = this.host.make(this.view.fx, "banner " + kind, this.host.text(key));
    this.animate(el, [
      { transform: "translate(-50%, -50%) scale(2.4)", opacity: 0, letterSpacing: "0.6em" },
      { transform: "translate(-50%, -50%) scale(1)", opacity: 1, letterSpacing: "0.12em", offset: 0.15 },
      { transform: "translate(-50%, -50%) scale(1.04)", opacity: 1, letterSpacing: "0.16em", offset: 0.8 },
      { transform: "translate(-50%, -50%) scale(1.1)", opacity: 0, letterSpacing: "0.3em" },
    ], kind === "limit" ? 1400 : 2600, true, "ease-out");
  }

  private shake(strength: number, duration: number): void {
    const s = strength;
    this.animate(this.view.stage, [
      { transform: "none" },
      { transform: `translate(${-s}px, ${s / 2}px)` },
      { transform: `translate(${s}px, ${-s / 2}px)` },
      { transform: `translate(${-s * 0.6}px, ${-s / 3}px)` },
      { transform: `translate(${s * 0.4}px, ${s / 3}px)` },
      { transform: "none" },
    ], duration);
  }

  /** A class on a dancer for a while: a shield, a cast, an aura. */
  private onDancer(slot: number, kind: string, duration: number): void {
    const dancer = this.view.dancers[slot];
    if (dancer && !this.dead.has(slot)) {
      const el = this.host.make(dancer, "aura " + kind);
      this.later(duration, () => el.remove());
    }
  }

  private fx(kind: string, at: Point): HTMLElement {
    const el = this.host.make(this.view.fx, "fx " + kind);
    el.style.left = at.x + "px";
    el.style.top = at.y + "px";
    return el;
  }

  /**
   * Runs an animation if the browser has the Web Animations API. A `remove`d element goes when
   * it ends, or right away without the API.
   */
  private animate(
    el: HTMLElement, frames: Keyframe[], duration: number, remove = false, easing = "ease-in-out", delay = 0,
  ): Animation | null {
    if (typeof el.animate !== "function") {
      if (remove) {
        el.remove();
      }
      return null;
    }
    const animation = el.animate(frames, { duration, easing, delay, fill: remove ? "both" : "none" });
    if (remove) {
      animation.onfinish = () => el.remove();
    }
    return animation;
  }

  // ---- where things are ------------------------------------------------------------------

  private icon(slot: number): HTMLElement | null {
    return this.view.dancers[slot]?.querySelector<HTMLElement>(".icon") || null;
  }

  /** The middle of a party member's icon, in px of the effects layer. */
  private slotPoint(slot: number): Point {
    const icon = this.icon(slot);
    return icon ? this.middleOf(icon) : this.toStage({ x: 50, y: 70 });
  }

  /** The middle of the boss, or a little under it. */
  private bossPoint(below = 0): Point {
    const p = this.middleOf(this.view.bossBody);
    return { x: p.x, y: p.y + below };
  }

  private middleOf(el: HTMLElement): Point {
    const base = this.view.fx.getBoundingClientRect();
    const rect = el.getBoundingClientRect();
    if (!rect.width && !rect.height) {
      return this.toStage(BOSS);
    }
    return { x: rect.left + rect.width / 2 - base.left, y: rect.top + rect.height / 2 - base.top };
  }

  /** A point of the model, in px of the stage. */
  private toStage(p: DancePoint): Point {
    const { width, height } = this.size();
    return { x: INSET + (p.x / 100) * (width - INSET * 2), y: INSET + (p.y / 100) * (height - INSET * 2) };
  }

  /** The stage is narrower than the arena on some screens: the telegraphs shrink with it. */
  private scale(): number {
    return (this.size().width - INSET * 2) / ARENA.width;
  }

  private size(): { width: number; height: number } {
    const { clientWidth, clientHeight } = this.view.stage;
    return { width: clientWidth || ARENA.width + INSET * 2, height: clientHeight || ARENA.height + INSET * 2 };
  }

  private later(ms: number, fn: () => void): void {
    const handle = setTimeout(() => {
      this.timers.delete(handle);
      fn();
    }, ms);
    this.timers.add(handle);
  }

  private cleanUp(): void {
    const { stage, boss, floor, fx, dancers } = this.view;
    this.castAnimation?.cancel();
    this.castAnimation = null;
    this.endCast();
    floor.replaceChildren();
    fx.replaceChildren();
    dancers.forEach(d => {
      d.classList.remove("dead", "low", "swap-in");
      d.querySelectorAll(".mark, .aura").forEach(el => el.remove());
      d.style.removeProperty("--hp");
    });
    stage.classList.remove("enraging");
    boss.classList.remove("casting", "dying", "laughing");
    boss.classList.add("gone");
    delete stage.dataset.fight;
    this.telegraphs.clear();
    this.dead.clear();
  }
}
