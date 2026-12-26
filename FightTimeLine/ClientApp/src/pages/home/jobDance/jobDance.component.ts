import {
  AfterViewInit, ChangeDetectionStrategy, ChangeDetectorRef, Component, ElementRef, Inject, Input, NgZone, OnDestroy, QueryList,
  Renderer2, ViewChild, ViewChildren,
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
import {
  DancePoint, FORMATIONS, Formation, PARTY_SIZE, PeekSide, Rect, hideSpots, nextFormation, peekSpot, pick, pickParty, pickSwaps,
  queueSpots,
} from "./jobDance.model";

/** One beat of the dance, in ms. The CSS reads the same value from --beat. */
const BEAT_MS = 520;
/** Beats the party holds a formation before it moves to the next one. */
const BEATS_PER_FORMATION = 8;
const FORMATION_MS = BEAT_MS * BEATS_PER_FORMATION;
/** The size of a dancer's icon in px, as --icon in the CSS. */
const ICON_PX = 44;
/** Formations the party dances on an outing, the first one included: some 21 seconds. */
const DANCE_FORMATIONS = 5;
/** Time in hiding before the next outing, in ms: a random time between the two. */
const OUTING_GAP_MS: [number, number] = [120_000, 180_000];
/** An outing that falls due while the tab is hidden checks again this often until it shows. */
const OUTING_RETRY_MS = 5000;
/** The share of outings that are a boss fight instead of a dance. */
const FIGHT_CHANCE = 1 / 20;
/** Time between peeks while the party hides, in ms: a random time between the two. */
const PEEK_GAP_MS: [number, number] = [8000, 20_000];
/** The share of peeks where two dancers look out at once. */
const TWO_PEEK_CHANCE = 0.25;
/** The share of peeks of the dancer at the right-most spot that go out of the bar's end. */
const END_PEEK_CHANCE = 0.5;
/** A peek: out over the edge, a look left and right, and back down. Matches the CSS. */
const PEEK_OUT_MS = 350;
const PEEK_LOOK_MS = 1200;
const PEEK_DUCK_MS = 350;
/** A dancer found peeking hops once before the party comes out. Matches the CSS. */
const FOUND_MS = BEAT_MS;
/** In hiding each dancer takes this long for a move, one after the other this far apart. Matches the CSS. */
const HIDE_MOVE_MS = 1100;
const HIDE_STAGGER_MS = 110;
/** How long the whole party takes for one move in hiding: to the line-up, behind the bar, or out. */
const HIDE_RUN_MS = HIDE_MOVE_MS + (PARTY_SIZE - 1) * HIDE_STAGGER_MS;
/** Every this many formations danced, one or two dancers swap out for another job of their role. */
const SWAP_EVERY = 3;
/** Swaps happen this many beats into a formation, once the party has landed. */
const SWAP_AT_BEAT = 3;
/** How long the leaving dancer takes to go, and the new one to arrive. Matches the CSS. */
const SWAP_OUT_MS = 320;
const SWAP_IN_MS = 650;
/** A second dancer leaves this long after the first. */
const SWAP_STAGGER_MS = 260;
/** This many clicks within the window summon a boss at once. */
const SUMMON_CLICKS = 5;
const SUMMON_WINDOW_MS = 1500;
/** A boss whose icon has not loaded by then is let go. */
const BOSS_LOAD_MS = 5000;

/** Hiding behind the bar, out dancing, or fighting a boss. The stage shows it as data-mode. */
type Mode = "hide" | "dance" | "fight";
type Timer = ReturnType<typeof setTimeout>;

interface Boss {
  name: string;
  icon: string;
}

interface Dancer {
  name: string;
  icon: string;
}

/** The command bar and the stage on the page, as last measured, and the size of an icon there. */
interface Cover {
  bar: Rect;
  stage: Rect;
  icon: number;
}

/**
 * Decorative: a random party of job icons that hides behind the command bar of the home page
 * hero. While it hides, now and then a dancer peeks over the bar, or out of its end, and ducks
 * again. Every two or three minutes the party comes out to dance through raid formations in the
 * free corner of the hero for some 20 seconds, now and then swapping a member for another job
 * of the same role, then it goes back into hiding. One outing in twenty is a fight with a raid
 * boss of FFLogs instead (bossFight.model plans the fight, bossFight.player draws it).
 * A click on a dancer that peeks out brings the party out at once, a click on the dance skips a
 * formation, and five quick clicks summon a boss. Without a bar to hide behind, the party fades
 * out in place between its outings.
 * Everything moves from timers outside Angular, by setting CSS variables and classes on the
 * dancers; only a party swap redraws the component, and only the component.
 */
@Component({
    selector: "job-dance",
    templateUrl: "./jobDance.component.html",
    styleUrls: ["./jobDance.component.css", "./bossFight.css"],
    changeDetection: ChangeDetectionStrategy.OnPush,
})
export class JobDanceComponent implements AfterViewInit, OnDestroy {

  /** The command bar the party hides behind. */
  @Input() hideBehind?: HTMLElement;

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
  private mode: Mode = "hide";
  /** Set while the party goes behind the bar ("in") or comes out from behind it ("out"). */
  private moving: "in" | "out" | null = null;
  /** Reduced motion: one still picture, no timers. */
  private reduced = false;
  private current = 0;
  private formationsDanced = 0;
  /** Formations still to come on this outing after the one the party dances now. */
  private formationsLeft = 0;
  private swapping = false;
  /** The bar and the stage, as last measured; null when there is no bar to hide behind. */
  private cover: Cover | null = null;
  /** The hide spots behind the bar, left to right, in the dancers' percent space. */
  private spots: DancePoint[] = [];
  /** Per slot, the index of its hide spot; shuffled each time the party hides. */
  private spotOf: number[] = [];
  /** The dancers peeking now, by slot, and where they look out. */
  private readonly peeking = new Map<number, PeekSide>();
  private peekTimer: Timer | null = null;
  private peekEnd: Timer | null = null;
  private outingTimer: Timer | null = null;
  private frame: number | null = null;
  /** Watches the text round the bar: when it reflows, the bar moves and the party follows. */
  private layoutObserver: ResizeObserver | null = null;
  /** The boss of the next fight, once its icon has loaded. */
  private nextBoss: Boss | null = null;
  private findingBoss = false;
  /** Called for: the boss fights as soon as its icon is in and the party is out. */
  private summoned = false;
  private clicks: number[] = [];
  private clickWindow: Timer | null = null;
  private fight: FightPlayer | null = null;
  private destroyed = false;
  private readonly onVisibility = () => {
    // a hidden tab draws nothing: the fight would play out unseen
    if (document.hidden) {
      this.fight?.stop();
    }
  };
  private readonly onResize = () => this.refit();
  /** Someone goes to type: whoever peeks ducks at once. */
  private readonly onBarFocus = () => this.duck();
  private beatTimer: ReturnType<typeof setInterval> | null = null;
  private readonly timeouts = new Set<Timer>();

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
    this.reduced = prefersReducedMotion();
    this.zone.runOutsideAngular(() => {
      window.addEventListener("resize", this.onResize);
      this.watchLayout();
      if (this.reduced) {
        // one still picture: the party behind the bar, one head over it; no timer
        this.hide(true);
        this.peekStill();
        return;
      }
      document.addEventListener("visibilitychange", this.onVisibility);
      this.hideBehind?.addEventListener("focusin", this.onBarFocus);
      // the party is in hiding from the start; the page may still settle, so look again next frame
      this.hide(true);
      if (typeof requestAnimationFrame === "function") {
        this.frame = requestAnimationFrame(() => {
          this.frame = null;
          this.refit();
        });
      }
    });
  }

  ngOnDestroy(): void {
    this.destroyed = true;
    if (this.clickWindow !== null) {
      clearTimeout(this.clickWindow);
    }
    document.removeEventListener("visibilitychange", this.onVisibility);
    window.removeEventListener("resize", this.onResize);
    this.layoutObserver?.disconnect();
    this.layoutObserver = null;
    this.hideBehind?.removeEventListener("focusin", this.onBarFocus);
    if (this.frame !== null && typeof cancelAnimationFrame === "function") {
      cancelAnimationFrame(this.frame);
      this.frame = null;
    }
    this.fight?.stop();
    this.timeouts.forEach(t => clearTimeout(t));
    this.timeouts.clear();
    this.stopBeat();
  }

  /**
   * A click on a dancer that peeks out finds the party: it comes out at once. A click on the
   * dance skips to the next formation and starts the count again. Five quick clicks, counted
   * across both, summon a boss.
   */
  onClick(event: Event): void {
    if (this.fight || this.reduced || this.moving === "in") {
      return;
    }
    // the click came in the zone; the timers it starts stay out of it
    this.zone.runOutsideAngular(() => {
      if (this.mode === "hide" && !this.moving) {
        const target = event.target as Element | null;
        const peeker = target?.closest?.(".dancer.peek");
        if (peeker) {
          peeker.classList.add("found");
          this.later(FOUND_MS, () => peeker.classList.remove("found"));
          if (!this.countClick()) {
            this.comeOut(false, FOUND_MS);
          }
        }
        return;
      }
      if (this.countClick() || this.moving || this.mode !== "dance") {
        return;
      }
      this.step();
      if (this.mode === "dance") {
        this.startBeat();
      }
    });
  }

  /** Counts a click toward a flurry; the fifth quick one summons a boss. True when it did. */
  private countClick(): boolean {
    const now = Date.now();
    this.clicks = [...this.clicks.filter(t => now - t < SUMMON_WINDOW_MS), now];
    this.catchClicks();
    if (this.clicks.length < SUMMON_CLICKS) {
      return false;
    }
    this.clicks = [];
    this.summon();
    return true;
  }

  // ---- hiding -----------------------------------------------------------------------------

  /**
   * The party goes into hiding: to a line-up at the bar's end, then behind the bar one after
   * the other, each to a fresh spot; or there at once. Then the peeks and the next outing are
   * planned. With no bar to hide behind, the party fades out where it stands.
   */
  private hide(instant = false): void {
    this.stopBeat();
    this.summoned = false;
    this.stage.nativeElement.classList.remove("summoning");
    this.setMode("hide");
    const cover = this.measure();
    this.stage.nativeElement.classList.toggle("fade", !cover);
    if (cover) {
      this.shuffleSpots();
      if (instant) {
        this.jump(() => this.place());
      } else {
        this.moving = "in";
        // the one nearest the bar goes in first, so nobody passes another in the line-up
        this.setOrder(spot => spot);
        const queue = queueSpots(cover.bar, cover.stage, cover.icon, this.dancers.length);
        this.placeAt(slot => queue[this.spotOf[slot]]);
        this.later(HIDE_RUN_MS, () => {
          this.place();
          this.later(HIDE_RUN_MS, () => (this.moving = null));
        });
      }
    }
    if (!this.reduced) {
      this.schedulePeek();
      this.scheduleOuting();
    }
  }

  /**
   * The bar moves when the text above it reflows: when the translated headline comes in after
   * the first frame, or a web font replaces its fallback. The hidden party follows it.
   */
  private watchLayout(): void {
    const copy = this.hideBehind?.parentElement;
    if (copy && typeof ResizeObserver === "function") {
      this.layoutObserver = new ResizeObserver(() => this.refit());
      this.layoutObserver.observe(copy);
    }
    if (this.hideBehind && typeof document !== "undefined") {
      document.fonts?.ready?.then(() => this.refit());
    }
  }

  /** The page moved or changed size: the hidden party follows the bar at once. */
  private refit(): void {
    if (this.destroyed || this.mode !== "hide" || this.moving) {
      return;
    }
    const cover = this.measure();
    this.stage.nativeElement.classList.toggle("fade", !cover);
    if (!cover) {
      return;
    }
    if (this.spotOf.length !== this.dancers.length) {
      this.shuffleSpots();
    }
    this.jump(() => this.place());
    if (this.reduced) {
      this.peekStill();
    }
  }

  /** Measures the bar and the stage, and works out the hide spots; null when there is no bar. */
  private measure(): Cover | null {
    const bar = this.hideBehind?.getBoundingClientRect();
    const stage = this.stage.nativeElement.getBoundingClientRect();
    // the page scales the stage down on a short screen: the box is the scaled one, so the icon is too
    const width = this.stage.nativeElement.offsetWidth;
    const icon = ICON_PX * (width ? stage.width / width : 1);
    // a stage no bigger than an icon is not shown (a narrow screen): nothing to work out
    if (!bar || bar.width <= 0 || bar.height <= 0 || stage.width <= icon || stage.height <= icon) {
      this.cover = null;
      return null;
    }
    this.cover = { bar, stage, icon };
    this.spots = hideSpots(bar, stage, icon, this.dancers.length);
    return this.cover;
  }

  /** Gives each dancer a fresh hide spot. */
  private shuffleSpots(): void {
    const order = pick(this.dancers.map((_, slot) => slot), this.dancers.length);
    this.spotOf = [];
    order.forEach((slot, spot) => (this.spotOf[slot] = spot));
  }

  /** Puts each hidden dancer on its spot, or where it peeks out. */
  private place(): void {
    const cover = this.cover;
    if (!cover) {
      return;
    }
    this.placeAt(slot => {
      const spot = this.spots[this.spotOf[slot]];
      const side = this.peeking.get(slot);
      return side ? peekSpot(spot, side, cover.bar, cover.stage, cover.icon) : spot;
    });
  }

  private placeAt(point: (slot: number) => DancePoint): void {
    this.dancerList().forEach((element, slot) => setPoint(element, point(slot)));
  }

  /** Who goes first on a move in hiding, by hide spot: the CSS waits --q steps before each. */
  private setOrder(rank: (spot: number) => number): void {
    this.dancerList().forEach((element, slot) => element.style.setProperty("--q", String(rank(this.spotOf[slot]))));
  }

  /** Moves the party without its transitions, so it is there at once. */
  private jump(move: () => void): void {
    const stage = this.stage.nativeElement;
    stage.classList.add("still");
    move();
    // draws the new places now, while transitions are off, so none starts when they come back
    void stage.offsetWidth;
    stage.classList.remove("still");
  }

  // ---- peeks ------------------------------------------------------------------------------

  private schedulePeek(): void {
    this.cancel(this.peekTimer);
    this.peekTimer = this.hideBehind ? this.later(between(PEEK_GAP_MS), () => this.peek()) : null;
  }

  /**
   * A dancer looks out over the bar, or out of its end, sometimes two at once; then they duck.
   * Nobody peeks while someone uses the bar, or while the tab is hidden.
   */
  private peek(): void {
    this.peekTimer = null;
    if (this.mode !== "hide" || this.moving === "out" || this.peeking.size) {
      return;
    }
    // still slipping behind the bar: wait for the next one
    if (this.moving || (typeof document !== "undefined" && document.hidden) || this.barInUse() || !this.measure()) {
      this.schedulePeek();
      return;
    }
    if (this.spotOf.length !== this.dancers.length) {
      this.shuffleSpots();
    }
    const last = this.dancers.length - 1;
    const slots = pick(this.dancers.map((_, slot) => slot), Math.random() < TWO_PEEK_CHANCE ? 2 : 1);
    for (const slot of slots) {
      // only the dancer at the right-most spot is near enough the bar's end to look out of it
      const side: PeekSide = this.spotOf[slot] === last && Math.random() < END_PEEK_CHANCE ? "end" : "top";
      this.peeking.set(slot, side);
      this.dancerList()[slot]?.classList.add("peek");
    }
    // everyone else to the spots as measured now: the bar may have moved since the party hid
    this.place();
    this.peekEnd = this.later(PEEK_OUT_MS + PEEK_LOOK_MS, () => this.duck());
  }

  /** The dancers that peek go back to their spots, and the next peek is planned. */
  private duck(): void {
    this.cancel(this.peekEnd);
    this.peekEnd = null;
    // a dancer found peeking stays out: the party comes out after it
    if (!this.peeking.size || this.reduced || this.moving) {
      return;
    }
    const slots = [...this.peeking.keys()];
    this.peeking.clear();
    this.place();
    this.later(PEEK_DUCK_MS, () => slots.forEach(slot => this.dancerList()[slot]?.classList.remove("peek")));
    this.schedulePeek();
  }

  /** Reduced motion: one dancer looks over the bar and stays so. */
  private peekStill(): void {
    if (!this.cover || this.peeking.size || !this.dancers.length) {
      return;
    }
    const [slot] = pick(this.dancers.map((_, i) => i), 1);
    this.peeking.set(slot, "top");
    this.dancerList()[slot]?.classList.add("peek");
    this.place();
  }

  /** The bar has the focus, or text in it. */
  private barInUse(): boolean {
    const bar = this.hideBehind;
    if (!bar) {
      return false;
    }
    return bar.contains(document.activeElement) || Array.from(bar.querySelectorAll("input")).some(input => !!input.value);
  }

  // ---- outings ----------------------------------------------------------------------------

  private scheduleOuting(): void {
    this.cancel(this.outingTimer);
    this.outingTimer = this.later(between(OUTING_GAP_MS), () => this.outing());
  }

  /** Time to come out: for a dance, or now and then for a boss fight. Never into a hidden tab. */
  private outing(): void {
    this.outingTimer = null;
    if (this.mode !== "hide" || this.moving) {
      return;
    }
    if (typeof document !== "undefined" && document.hidden) {
      this.outingTimer = this.later(OUTING_RETRY_MS, () => this.outing());
      return;
    }
    this.comeOut(Math.random() < FIGHT_CHANCE);
  }

  /**
   * The party comes out: out of the bar's end to the line-up, one after the other, then it
   * bursts into its first formation. The run stays clear of the headline. With `fight`, it then
   * calls a boss.
   */
  private comeOut(fight: boolean, delay = 0): void {
    this.moving = "out";
    this.cancel(this.peekTimer);
    this.cancel(this.outingTimer);
    this.cancel(this.peekEnd);
    this.peekTimer = this.outingTimer = this.peekEnd = null;
    const go = () => {
      const peekers = [...this.peeking.keys()];
      this.peeking.clear();
      peekers.forEach(slot => this.dancerList()[slot]?.classList.remove("peek"));
      const cover = this.stage.nativeElement.classList.contains("fade") ? null : this.measure();
      if (!cover) {
        this.burst(fight);
        return;
      }
      if (this.spotOf.length !== this.dancers.length) {
        this.shuffleSpots();
      }
      // the one nearest the bar's end goes first, so nobody passes another on the way out
      const last = this.dancers.length - 1;
      this.setOrder(spot => last - spot);
      const queue = queueSpots(cover.bar, cover.stage, cover.icon, this.dancers.length);
      this.placeAt(slot => queue[this.spotOf[slot]]);
      this.later(HIDE_RUN_MS, () => this.burst(fight));
    };
    if (delay > 0) {
      this.later(delay, go);
    } else {
      go();
    }
  }

  /** Out of hiding: the party bursts into its first formation and dances the outing. */
  private burst(fight: boolean): void {
    this.moving = null;
    this.stage.nativeElement.classList.remove("fade");
    this.setMode("dance");
    this.formationsLeft = DANCE_FORMATIONS - 1;
    this.advance();
    this.startBeat();
    if (fight) {
      this.summon();
    } else {
      // a flurry of clicks while the party came out
      this.tryFight();
    }
  }

  // ---- the dance --------------------------------------------------------------------------

  private startBeat(): void {
    this.stopBeat();
    this.beatTimer = setInterval(() => this.onBeat(), FORMATION_MS);
  }

  private stopBeat(): void {
    if (this.beatTimer !== null) {
      clearInterval(this.beatTimer);
      this.beatTimer = null;
    }
  }

  private onBeat(): void {
    // a hidden tab draws nothing: keep still and save the work
    if (typeof document !== "undefined" && document.hidden) {
      return;
    }
    this.step();
  }

  /** The next formation of the outing, or back into hiding after its last one. */
  private step(): void {
    if (this.formationsLeft <= 0) {
      this.hide();
      return;
    }
    this.formationsLeft--;
    this.advance();
  }

  private advance(): void {
    this.current = nextFormation(this.current, FORMATIONS.length);
    this.apply(FORMATIONS[this.current]);
    if (++this.formationsDanced % SWAP_EVERY === 0) {
      this.later(BEAT_MS * SWAP_AT_BEAT, () => this.swap());
    }
  }

  /** One dancer leaves, sometimes two, and a job of the same role takes each place. */
  private swap(): void {
    // quick clicks can bring the next swap round before this one is done: the party it would
    // pick from is not settled yet, so let it pass; nobody leaves in a fight or on the way to hide
    if (this.swapping || this.mode !== "dance" || this.moving) {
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
    this.clickWindow = setTimeout(() => {
      this.clickWindow = null;
      stage.classList.remove("clicking");
    }, SUMMON_WINDOW_MS);
  }

  /** Calls a boss: it fights as soon as its icon is in and the party is out of hiding. */
  private summon(): void {
    // the boss may take a moment to load: a portal answers at once
    this.summoned = true;
    this.stage.nativeElement.classList.add("summoning");
    if (this.mode === "hide" && !this.moving) {
      this.comeOut(false);
    }
    this.findBoss();
    this.tryFight();
  }

  private tryFight(): void {
    if (this.summoned && this.nextBoss && !this.fight && !this.destroyed && this.mode === "dance" && !this.moving) {
      this.startFight(this.nextBoss);
    }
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
        this.tryFight();
      } else {
        this.loadBoss(candidates);
      }
    };
    image.onload = () => settle(true);
    image.onerror = () => settle(false);
    this.later(BOSS_LOAD_MS, () => settle(false));
    image.src = url;
  }

  /** No boss can be had: the party dances its outing instead. */
  private giveUpBoss(): void {
    this.findingBoss = false;
    this.summoned = false;
    this.stage.nativeElement.classList.remove("summoning");
  }

  /** The boss spawns: the dance stops and the party fights it to the end. */
  private startFight(boss: Boss): void {
    this.stopBeat();
    this.setMode("fight");
    this.nextBoss = null;
    this.summoned = false;
    this.stage.nativeElement.classList.remove("summoning");
    this.bossName.nativeElement.textContent = boss.name;
    this.bossIcon.nativeElement.src = boss.icon;
    const plan = planFight(this.party.map(job => fightRoleOf(job.role)));
    this.fight = new FightPlayer({
      stage: this.stage.nativeElement,
      dancers: this.dancerList(),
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

  /**
   * After the fight the party holds a pose for one formation, a jump for joy after a kill or a
   * regroup after a wipe, then goes back into hiding.
   */
  private endFight(killed: boolean): void {
    this.fight = null;
    if (this.destroyed) {
      return;
    }
    this.setMode("dance");
    this.current = FORMATIONS.findIndex(f => f.name === (killed ? "stack" : "spread"));
    this.apply(FORMATIONS[this.current]);
    this.formationsLeft = 0;
    this.startBeat();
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

  // ---- helpers ----------------------------------------------------------------------------

  private setMode(mode: Mode): void {
    this.mode = mode;
    this.stage.nativeElement.dataset.mode = mode;
  }

  private apply(formation: Formation): void {
    this.stage.nativeElement.dataset.move = formation.move;
    this.stage.nativeElement.dataset.formation = formation.name;
    this.dancerList().forEach((element, i) => {
      setPoint(element, formation.points[i]);
      element.style.setProperty("--phase", String(formation.phases[i] || 0));
    });
  }

  private dancerList(): HTMLElement[] {
    return (this.dancerElements?.toArray() || []).map(ref => ref.nativeElement);
  }

  private dancerOf(job: IJob): Dancer {
    return {
      name: (job.fullNameTranslation as Record<string, string> | undefined)?.[this.lang] || job.fullName || job.name,
      icon: job.icon,
    };
  }

  /** A timeout the component clears when it goes away. */
  private later(ms: number, fn: () => void): Timer {
    const handle = setTimeout(() => {
      this.timeouts.delete(handle);
      fn();
    }, ms);
    this.timeouts.add(handle);
    return handle;
  }

  private cancel(handle: Timer | null): void {
    if (handle !== null) {
      clearTimeout(handle);
      this.timeouts.delete(handle);
    }
  }
}

function setPoint(element: HTMLElement, point: DancePoint): void {
  element.style.setProperty("--x", point.x + "%");
  element.style.setProperty("--y", point.y + "%");
}

/** A random time between the two, in ms. */
function between([min, max]: [number, number]): number {
  return min + Math.random() * (max - min);
}

function prefersReducedMotion(): boolean {
  return typeof window !== "undefined" && !!window.matchMedia
    && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}
