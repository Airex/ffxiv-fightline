import {
  AfterViewInit, ChangeDetectionStrategy, ChangeDetectorRef, Component, ElementRef, Inject, NgZone, OnDestroy, QueryList, Renderer2,
  ViewChild, ViewChildren,
} from "@angular/core";
import { TranslateService } from "@ngx-translate/core";
import { first } from "rxjs/operators";
import { Encounter } from "../../../core/FFLogs";
import { IJob, Role } from "../../../core/Models";
import { raidZones } from "../../../dialogs/bossTemplatesDialog/bossTemplates.model";
import { bossIconUrl } from "../../../dialogs/ffLogsImportDialog/ffLogsImport.model";
import { gameServiceToken } from "../../../services/game.service-provider";
import { IGameService } from "../../../services/game.service-interface";
import { fightRoleOf, planFight } from "./bossFight.model";
import { FightHost, FightPlayer } from "./bossFight.player";
import { FORMATIONS, Formation, nextFormation, pick, pickParty, pickSwaps } from "./jobDance.model";

/** One beat of the dance, in ms. The CSS reads the same value from --beat. */
const BEAT_MS = 520;
/** Beats the party holds a formation before it moves to the next one. */
const BEATS_PER_FORMATION = 8;
/** The party gathers in the middle first, then bursts into its first formation. */
const ENTRY_DELAY_MS = 450;
/** Every this many formations, one or two dancers swap out for another job of their role. */
const SWAP_EVERY = 3;
/** Swaps happen this many beats into a formation, once the party has landed. */
const SWAP_AT_BEAT = 3;
/** How long the leaving dancer takes to go, and the new one to arrive. Matches the CSS. */
const SWAP_OUT_MS = 320;
const SWAP_IN_MS = 650;
/** A second dancer leaves this long after the first. */
const SWAP_STAGGER_MS = 260;
/** The first boss comes after this many formations, the next ones after FIGHT_GAP more. */
const FIRST_FIGHT_AFTER = 3;
const FIGHT_GAP: [number, number] = [4, 7];
/** This many clicks within the window summon a boss at once. */
const SUMMON_CLICKS = 5;
const SUMMON_WINDOW_MS = 1500;
/** A boss whose icon has not loaded by then is let go. */
const BOSS_LOAD_MS = 5000;

interface Boss {
  name: string;
  icon: string;
}

interface Dancer {
  name: string;
  icon: string;
}

/**
 * Decorative: a random party of job icons dancing through raid formations in the free corner
 * of the home page hero, now and then swapping a member for another job of the same role.
 * Every few formations a raid boss of FFLogs spawns and the party fights it (bossFight.model
 * plans the fight, bossFight.player draws it); then the dance goes on.
 * Formations change from a timer outside Angular, by setting CSS variables on the dancers;
 * only a party swap redraws the component, and only the component.
 */
@Component({
    selector: "job-dance",
    templateUrl: "./jobDance.component.html",
    styleUrls: ["./jobDance.component.css", "./bossFight.css"],
    changeDetection: ChangeDetectionStrategy.OnPush,
})
export class JobDanceComponent implements AfterViewInit, OnDestroy {

  @ViewChild("stage", { static: true }) stage: ElementRef<HTMLElement>;
  @ViewChildren("dancer") dancerElements: QueryList<ElementRef<HTMLElement>>;
  @ViewChild("floor", { static: true }) floor: ElementRef<HTMLElement>;
  @ViewChild("fx", { static: true }) fx: ElementRef<HTMLElement>;
  @ViewChild("boss", { static: true }) boss: ElementRef<HTMLElement>;
  @ViewChild("bossBody", { static: true }) bossBody: ElementRef<HTMLElement>;
  @ViewChild("bossIcon", { static: true }) bossIcon: ElementRef<HTMLImageElement>;
  @ViewChild("bossName", { static: true }) bossName: ElementRef<HTMLElement>;
  @ViewChild("bossHp", { static: true }) bossHp: ElementRef<HTMLElement>;
  @ViewChild("bossLag", { static: true }) bossLag: ElementRef<HTMLElement>;
  @ViewChild("bossPercent", { static: true }) bossPercent: ElementRef<HTMLElement>;
  @ViewChild("castBar", { static: true }) castBar: ElementRef<HTMLElement>;
  @ViewChild("castName", { static: true }) castName: ElementRef<HTMLElement>;
  @ViewChild("castFill", { static: true }) castFill: ElementRef<HTMLElement>;

  dancers: Dancer[];
  readonly beat = BEAT_MS;

  private party: IJob[];
  private readonly jobs: IJob[];
  private readonly lang: string;
  private current = 0;
  private formationsDanced = 0;
  private swapping = false;
  private nextFightAt = FIRST_FIGHT_AFTER;
  /** The boss of the next fight, once its icon has loaded. */
  private nextBoss: Boss | null = null;
  private findingBoss = false;
  /** Clicked for: the boss fights as soon as its icon is in. */
  private summoned = false;
  private clicks: number[] = [];
  private clickWindow: ReturnType<typeof setTimeout> | null = null;
  private fight: FightPlayer | null = null;
  private destroyed = false;
  private readonly onVisibility = () => {
    // a hidden tab draws nothing: the fight would play out unseen
    if (document.hidden) {
      this.fight?.stop();
    }
  };
  private timer: ReturnType<typeof setInterval> | null = null;
  private readonly timeouts = new Set<ReturnType<typeof setTimeout>>();

  constructor(
    @Inject(gameServiceToken) private gameService: IGameService,
    private translate: TranslateService,
    private zone: NgZone,
    private cdr: ChangeDetectorRef,
    private renderer: Renderer2,
  ) {
    this.lang = translate.getCurrentLang();
    this.jobs = gameService.jobRegistry.getJobs().filter(j => j.icon);
    const byRole = (role: Role) => this.jobs.filter(j => j.role === role);
    this.party = pickParty<IJob>({
      tanks: byRole(Role.Tank),
      healers: byRole(Role.Healer),
      melee: byRole(Role.Melee),
      ranged: byRole(Role.Range),
      casters: byRole(Role.Caster),
    });
    this.dancers = this.party.map(job => this.dancerOf(job));
  }

  ngAfterViewInit(): void {
    this.apply(FORMATIONS[0]);
    if (prefersReducedMotion()) {
      // one still picture: the party spread out, no timer
      this.current = FORMATIONS.findIndex(f => f.name === "spread");
      this.apply(FORMATIONS[this.current]);
      return;
    }
    this.zone.runOutsideAngular(() => {
      document.addEventListener("visibilitychange", this.onVisibility);
      this.later(ENTRY_DELAY_MS, () => {
        this.advance();
        this.startTimer();
      });
    });
  }

  ngOnDestroy(): void {
    this.destroyed = true;
    if (this.clickWindow !== null) {
      clearTimeout(this.clickWindow);
    }
    document.removeEventListener("visibilitychange", this.onVisibility);
    this.fight?.stop();
    this.timeouts.forEach(t => clearTimeout(t));
    this.timeouts.clear();
    if (this.timer !== null) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  /**
   * A click on the dance skips to the next formation and starts the count again; a flurry of
   * clicks summons a boss.
   */
  skip(): void {
    if (this.timer === null || this.fight) {
      return;
    }
    const now = Date.now();
    this.clicks = [...this.clicks.filter(t => now - t < SUMMON_WINDOW_MS), now];
    this.catchClicks();
    if (this.clicks.length >= SUMMON_CLICKS) {
      this.clicks = [];
      // the click came in the zone; the fight's timers stay out of it
      this.zone.runOutsideAngular(() => this.summon());
      return;
    }
    this.advance(true);
    clearInterval(this.timer);
    this.zone.runOutsideAngular(() => this.startTimer());
  }

  private startTimer(): void {
    this.timer = setInterval(() => this.advance(), BEAT_MS * BEATS_PER_FORMATION);
  }

  private advance(force = false): void {
    // a hidden tab draws nothing: keep still and save the work
    if (!force && typeof document !== "undefined" && document.hidden) {
      return;
    }
    if (this.fight) {
      return;
    }
    if (this.formationsDanced >= this.nextFightAt - 1) {
      this.findBoss();
    }
    if (!force && this.formationsDanced >= this.nextFightAt && this.nextBoss) {
      this.startFight(this.nextBoss);
      return;
    }
    this.current = nextFormation(this.current, FORMATIONS.length);
    this.apply(FORMATIONS[this.current]);
    if (++this.formationsDanced % SWAP_EVERY === 0) {
      this.later(BEAT_MS * SWAP_AT_BEAT, () => this.swap());
    }
  }

  /** One dancer leaves, sometimes two, and a job of the same role takes each place. */
  private swap(): void {
    // quick clicks can bring the next swap round before this one is done: the party it would
    // pick from is not settled yet, so let it pass; nobody leaves in the middle of a fight
    if (this.swapping || this.fight) {
      return;
    }
    const count = Math.random() < 0.3 ? 2 : 1;
    const swaps = pickSwaps(this.party, job => this.jobs.filter(j => j.role === job.role), count);
    if (!swaps.length) {
      return;
    }
    this.swapping = true;
    this.later((swaps.length - 1) * SWAP_STAGGER_MS + SWAP_OUT_MS + SWAP_IN_MS, () => (this.swapping = false));
    swaps.forEach(({ slot, job }, n) => {
      this.later(n * SWAP_STAGGER_MS, () => {
        const element = this.dancerElements?.get(slot)?.nativeElement;
        if (!element) {
          return;
        }
        element.classList.remove("swap-in");
        element.classList.add("swap-out");
        this.later(SWAP_OUT_MS, () => {
          this.party = this.party.map((j, i) => (i === slot ? job : j));
          this.dancers = this.dancers.map((d, i) => (i === slot ? this.dancerOf(job) : d));
          this.cdr.detectChanges();
          element.classList.remove("swap-out");
          element.classList.add("swap-in");
          this.later(SWAP_IN_MS, () => element.classList.remove("swap-in"));
        });
      });
    });
  }

  // ---- boss fights ------------------------------------------------------------------------

  /**
   * Picks a raid boss of FFLogs and loads its icon ahead of the fight. The zones come from the
   * same cache as the boss templates. A boss whose icon does not load is let go, and so is the
   * fight if no boss can be had: the party dances on.
   */
  private findBoss(): void {
    if (this.nextBoss || this.findingBoss) {
      return;
    }
    this.findingBoss = true;
    this.gameService.dataService.getZones().pipe(first()).subscribe({
      next: zones => {
        const encounters = raidZones(zones).flatMap(z => z.encounters);
        this.loadBoss(pick(encounters, 3));
      },
      error: () => this.giveUpBoss(),
    });
  }

  /**
   * Only the icons take clicks, and a click sends them elsewhere: for a while after one, the
   * whole stage takes them, so a flurry counts wherever the dancers went.
   */
  private catchClicks(): void {
    const stage = this.stage.nativeElement;
    stage.classList.add("clicking");
    if (this.clickWindow !== null) {
      clearTimeout(this.clickWindow);
    }
    this.zone.runOutsideAngular(() => {
      this.clickWindow = setTimeout(() => {
        this.clickWindow = null;
        stage.classList.remove("clicking");
      }, SUMMON_WINDOW_MS);
    });
  }

  private summon(): void {
    if (this.nextBoss) {
      this.startFight(this.nextBoss);
      return;
    }
    // the boss may take a moment to load: a portal answers the clicks at once
    this.summoned = true;
    this.stage.nativeElement.classList.add("summoning");
    this.findBoss();
  }

  private loadBoss(candidates: Encounter[]): void {
    const encounter = candidates.shift();
    if (!encounter || this.destroyed) {
      this.giveUpBoss();
      return;
    }
    const image = new Image();
    const url = bossIconUrl(encounter.id);
    let settled = false;
    const settle = (ok: boolean) => {
      if (settled) {
        return;
      }
      settled = true;
      if (ok) {
        this.nextBoss = { name: encounter.name, icon: url };
        this.findingBoss = false;
        if (this.summoned && !this.fight && !this.destroyed) {
          this.startFight(this.nextBoss);
        }
      } else {
        this.loadBoss(candidates);
      }
    };
    image.onload = () => settle(true);
    image.onerror = () => settle(false);
    this.later(BOSS_LOAD_MS, () => settle(false));
    image.src = url;
  }

  private giveUpBoss(): void {
    this.findingBoss = false;
    this.summoned = false;
    this.stage.nativeElement.classList.remove("summoning");
    this.nextFightAt = this.formationsDanced + FIGHT_GAP[1];
  }

  /** The boss spawns: the dance stops and the party fights it to the end. */
  private startFight(boss: Boss): void {
    if (this.timer !== null) {
      clearInterval(this.timer);
      this.timer = null;
    }
    this.nextBoss = null;
    this.summoned = false;
    this.stage.nativeElement.classList.remove("summoning");
    this.bossName.nativeElement.textContent = boss.name;
    this.bossIcon.nativeElement.src = boss.icon;
    const plan = planFight(this.party.map(job => fightRoleOf(job.role)));
    this.fight = new FightPlayer({
      stage: this.stage.nativeElement,
      dancers: (this.dancerElements?.toArray() || []).map(ref => ref.nativeElement),
      boss: this.boss.nativeElement,
      bossBody: this.bossBody.nativeElement,
      bossHp: this.bossHp.nativeElement,
      bossLag: this.bossLag.nativeElement,
      bossPercent: this.bossPercent.nativeElement,
      castBar: this.castBar.nativeElement,
      castName: this.castName.nativeElement,
      castFill: this.castFill.nativeElement,
      floor: this.floor.nativeElement,
      fx: this.fx.nativeElement,
    }, this.fightHost());
    this.fight.play(plan.events, () => this.endFight(plan.outcome === "kill"));
  }

  /** After the fight the party dances on: a jump for joy after a kill, a regroup after a wipe. */
  private endFight(killed: boolean): void {
    this.fight = null;
    if (this.destroyed) {
      return;
    }
    const [min, max] = FIGHT_GAP;
    this.nextFightAt = this.formationsDanced + min + Math.floor(Math.random() * (max - min + 1));
    this.current = FORMATIONS.findIndex(f => f.name === (killed ? "stack" : "spread"));
    this.apply(FORMATIONS[this.current]);
    this.startTimer();
  }

  private fightHost(): FightHost {
    const numbers = new Intl.NumberFormat(this.lang || undefined);
    return {
      make: (parent, className, text) => {
        // made by the renderer, so the component's styles reach it
        const el: HTMLElement = this.renderer.createElement("span");
        el.className = className;
        if (text) {
          el.textContent = text;
        }
        parent.appendChild(el);
        return el;
      },
      text: key => this.translate.instant("home.raid." + key),
      format: value => numbers.format(value),
    };
  }

  private apply(formation: Formation): void {
    this.stage.nativeElement.dataset.move = formation.move;
    this.stage.nativeElement.dataset.formation = formation.name;
    (this.dancerElements?.toArray() || []).forEach((ref, i) => {
      const point = formation.points[i];
      const style = ref.nativeElement.style;
      style.setProperty("--x", point.x + "%");
      style.setProperty("--y", point.y + "%");
      style.setProperty("--phase", String(formation.phases[i] || 0));
    });
  }

  private dancerOf(job: IJob): Dancer {
    return {
      name: (job.fullNameTranslation as Record<string, string> | undefined)?.[this.lang] || job.fullName || job.name,
      icon: job.icon,
    };
  }

  /** A timeout the component clears when it goes away. */
  private later(ms: number, fn: () => void): void {
    const handle = setTimeout(() => {
      this.timeouts.delete(handle);
      fn();
    }, ms);
    this.timeouts.add(handle);
  }
}

function prefersReducedMotion(): boolean {
  return typeof window !== "undefined" && !!window.matchMedia
    && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}
