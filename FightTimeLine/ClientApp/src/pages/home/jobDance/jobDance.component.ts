import {
  AfterViewInit, ChangeDetectionStrategy, ChangeDetectorRef, Component, ElementRef, Inject, NgZone, OnDestroy, QueryList, ViewChild,
  ViewChildren,
} from "@angular/core";
import { TranslateService } from "@ngx-translate/core";
import { IJob, Role } from "../../../core/Models";
import { gameServiceToken } from "../../../services/game.service-provider";
import { IGameService } from "../../../services/game.service-interface";
import { FORMATIONS, Formation, nextFormation, pickParty, pickSwaps } from "./jobDance.model";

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

interface Dancer {
  name: string;
  icon: string;
}

/**
 * Decorative: a random party of job icons dancing through raid formations in the free corner
 * of the home page hero, now and then swapping a member for another job of the same role.
 * Formations change from a timer outside Angular, by setting CSS variables on the dancers;
 * only a party swap redraws the component, and only the component.
 */
@Component({
  selector: "job-dance",
  templateUrl: "./jobDance.component.html",
  styleUrls: ["./jobDance.component.css"],
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: false,
})
export class JobDanceComponent implements AfterViewInit, OnDestroy {

  @ViewChild("stage", { static: true }) stage: ElementRef<HTMLElement>;
  @ViewChildren("dancer") dancerElements: QueryList<ElementRef<HTMLElement>>;

  dancers: Dancer[];
  readonly beat = BEAT_MS;

  private party: IJob[];
  private readonly jobs: IJob[];
  private readonly lang: string;
  private current = 0;
  private formationsDanced = 0;
  private swapping = false;
  private timer: ReturnType<typeof setInterval> | null = null;
  private readonly timeouts = new Set<ReturnType<typeof setTimeout>>();

  constructor(
    @Inject(gameServiceToken) gameService: IGameService,
    translate: TranslateService,
    private zone: NgZone,
    private cdr: ChangeDetectorRef,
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
      this.later(ENTRY_DELAY_MS, () => {
        this.advance();
        this.startTimer();
      });
    });
  }

  ngOnDestroy(): void {
    this.timeouts.forEach(t => clearTimeout(t));
    this.timeouts.clear();
    if (this.timer !== null) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  /** A click on the dance skips to the next formation and starts the count again. */
  skip(): void {
    if (this.timer === null) {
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
    this.current = nextFormation(this.current, FORMATIONS.length);
    this.apply(FORMATIONS[this.current]);
    if (++this.formationsDanced % SWAP_EVERY === 0) {
      this.later(BEAT_MS * SWAP_AT_BEAT, () => this.swap());
    }
  }

  /** One dancer leaves, sometimes two, and a job of the same role takes each place. */
  private swap(): void {
    // quick clicks can bring the next swap round before this one is done: the party it would
    // pick from is not settled yet, so let it pass
    if (this.swapping) {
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
