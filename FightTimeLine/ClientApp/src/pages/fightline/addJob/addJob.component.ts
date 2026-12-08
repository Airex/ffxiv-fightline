import { Component, ElementRef, EventEmitter, HostListener, Inject, Output, ViewChild, ChangeDetectionStrategy } from "@angular/core";
import { IGameService } from "../../../services/game.service-interface";
import { gameServiceToken } from "../../../services/game.service-provider";
import { VisStorageService } from "../../../services/VisStorageService";
import { PresenterManager } from "../../../core/PresentationManager";
import { findJob, JobColumn, jobColumns, jobCounts, JobTile, jobTile, moveFocus, positionOf } from "./addJob.model";

/** A job of the plan, as the panel lists it. */
export interface PartyMember extends JobTile {
  id: string;
}

/** How long typed letters count as one name. */
const TYPING_PAUSE = 800;

/**
 * The Add Job button of the plan toolbar and its panel: the jobs by role, to build the party
 * from. The panel stays open, so a whole party is added in one go, and shows what the plan has.
 */
@Component({
    selector: "addJob",
    templateUrl: "./addJob.component.html",
    styleUrls: ["../toolbar-panel.css", "./addJob.component.css"],
    changeDetection: ChangeDetectionStrategy.Eager,
    standalone: false
})
export class AddJobComponent {
  public presenterManager: PresenterManager;
  open = false;
  columns: JobColumn[] = [];
  /** The job added last: it is told to those who do not see it appear, and drawn in with a small move. */
  lastAdded: PartyMember | JobTile | null = null;

  @Output() public added: EventEmitter<string> = new EventEmitter();

  @ViewChild("trigger", { read: ElementRef }) trigger?: ElementRef<HTMLElement>;
  @ViewChild("panel") panel?: ElementRef<HTMLElement>;

  private typed = "";
  private typedAt = 0;

  constructor(
    private visStorage: VisStorageService,
    @Inject(gameServiceToken) public gameService: IGameService
  ) {
    this.presenterManager = this.visStorage.presenter;
  }

  /** The jobs of the plan, in the order of their rows. */
  get party(): PartyMember[] {
    const language = this.presenterManager.language;
    return this.visStorage.holders.jobs.getAll()
      .slice()
      .sort((a, b) => (a.index || 0) - (b.index || 0))
      .map(j => ({ ...jobTile(j.job, language), id: j.id }));
  }

  get counts(): Record<string, number> {
    return jobCounts(this.visStorage.holders.jobs.getAll().map(j => j.job.name));
  }

  onOpenChange(open: boolean): void {
    if (open) {
      // the jobs have the names of the language the site is in now
      this.columns = jobColumns(this.gameService.jobRegistry.getJobs(), this.presenterManager.language);
      this.lastAdded = null;
      this.typed = "";
      // keyboard users land in the panel, which is drawn outside the toolbar
      setTimeout(() => this.panel?.nativeElement.focus());
    } else if (this.open && this.panel?.nativeElement.contains(document.activeElement)) {
      // closed with the keyboard: the focus would be lost with the panel. After a click
      // somewhere else on the page it is where the click put it, and stays there
      this.trigger?.nativeElement.focus();
    }
    this.open = open;
  }

  close(): void {
    this.open = false;
    this.trigger?.nativeElement.focus();
  }

  /** Escape closes the panel. The panel does so itself while the focus is in it: this is for when it is not. */
  @HostListener("document:keydown.escape")
  onEscape(): void {
    if (this.open) {
      this.close();
    }
  }

  add(job: JobTile): void {
    const jobs = this.visStorage.holders.jobs;
    const before = new Set(jobs.getAll().map(j => j.id));
    this.added.emit(job.name);
    // the page adds the job at once: the one that is new is the one this click made
    const made = jobs.getAll().find(j => !before.has(j.id));
    this.lastAdded = made ? { ...job, id: made.id } : job;
    this.typed = "";
  }

  /** The id the job added last has in the plan, if the page added it. */
  get lastId(): string | null {
    return this.lastAdded && "id" in this.lastAdded ? this.lastAdded.id : null;
  }

  /**
   * The arrow keys move between the jobs, and typing the start of a name or an abbreviation
   * goes to its job. Enter and Space then add it, as they press any button.
   */
  onKey(event: KeyboardEvent): void {
    if (event.ctrlKey || event.metaKey || event.altKey) {
      return;
    }
    const focused = (event.target as HTMLElement | null)?.getAttribute?.("data-job") || null;
    const position = moveFocus(this.columns, focused ? positionOf(this.columns, focused) : null, event.key);
    if (position) {
      event.preventDefault();
      this.focusJob(this.columns[position.column].jobs[position.row]);
      return;
    }
    if (event.key.length !== 1 || event.key === " ") {
      return;
    }
    const now = Date.now();
    this.typed = now - this.typedAt > TYPING_PAUSE ? event.key : this.typed + event.key;
    this.typedAt = now;
    // a letter that fits no job starts a new name
    const job = findJob(this.columns, this.typed) || findJob(this.columns, this.typed = event.key);
    if (job) {
      this.focusJob(job);
    }
  }

  trackColumn(_: number, column: JobColumn): string {
    return column.id;
  }

  trackJob(_: number, job: JobTile): string {
    return job.name;
  }

  trackMember(_: number, member: PartyMember): string {
    return member.id;
  }

  private focusJob(job: JobTile): void {
    this.panel?.nativeElement.querySelector<HTMLElement>(`[data-job="${job.name}"]`)?.focus();
  }
}
