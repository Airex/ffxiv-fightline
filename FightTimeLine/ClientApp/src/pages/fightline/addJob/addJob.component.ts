import { Component, ElementRef, EventEmitter, HostListener, Inject, Output, ViewChild, ChangeDetectionStrategy } from "@angular/core";
import { TranslateService, TranslatePipe } from "@ngx-translate/core";
import { marker } from "@biesbjerg/ngx-translate-extract-marker";
import { IGameService } from "../../../services/game.service-interface";
import { gameServiceToken } from "../../../services/game.service-provider";
import { VisStorageService } from "../../../services/VisStorageService";
import { LocalStorageService } from "../../../services/LocalStorageService";
import { PresenterManager } from "../../../core/PresentationManager";
import type { JobMap } from "../../../core/Maps";
import { JobToAdd, jobsToAdd, loadParties, membersInPlan, Party, PartyMember as RosterMember, partyFromPlan, PartyStorage, PlanJob, saveParties, selectedParty, uniquePartyName, updatePartyFromPlan, jobsOfMember } from "../../../core/Parties";
import { findJob, JobColumn, jobColumns, jobCounts, JobTile, jobTile, moveFocus, positionOf } from "./addJob.model";
import { NzSpaceCompactItemDirective } from "ng-zorro-antd/space";
import { NzButtonComponent } from "ng-zorro-antd/button";
import { NzWaveDirective } from "ng-zorro-antd/core/wave";
import { ɵNzTransitionPatchDirective } from "ng-zorro-antd/core/transition-patch";
import { NzPopoverDirective } from "ng-zorro-antd/popover";
import { PopoverToggleDirective } from "../../../helpers/popoverToggle.directive";
import { NzInputDirective } from "ng-zorro-antd/input";
import { FormsModule } from "@angular/forms";
import { NzIconDirective } from "ng-zorro-antd/icon";
import { NgClass } from "@angular/common";

/** A job of the plan, as the panel lists it. */
export interface PartyMember extends JobTile {
  id: string;
}

/** A member of a saved party, as the panel lists it. */
export interface RosterTile {
  member: RosterMember;
  job?: JobTile;
  inPlan: boolean;
}

/** How long typed letters count as one name. */
const TYPING_PAUSE = 800;

/**
 * The Add Job button of the plan toolbar and its panel: the jobs by role, to build the party
 * from, with each role's slots before its jobs. The panel stays open, so a whole party is added in one go, and shows what the plan has.
 */
@Component({
    selector: "addJob",
    templateUrl: "./addJob.component.html",
    styleUrls: ["../toolbar-panel.css", "./addJob.component.css"],
    changeDetection: ChangeDetectionStrategy.Eager,
    imports: [NzSpaceCompactItemDirective, NzButtonComponent, NzWaveDirective, ɵNzTransitionPatchDirective, NzPopoverDirective, PopoverToggleDirective, NzInputDirective, FormsModule, NzIconDirective, NgClass, TranslatePipe]
})
export class AddJobComponent {
  public presenterManager: PresenterManager;
  open = false;
  columns: JobColumn[] = [];
  /** The job added last: it is told to those who do not see it appear, and drawn in with a small move. */
  lastAdded: PartyMember | JobTile | null = null;

  @Output() public added: EventEmitter<string> = new EventEmitter();
  /** Members of a party to add, with their names and stats. */
  @Output() public addMembers: EventEmitter<JobToAdd[]> = new EventEmitter();
  /** The jobs of the plan to remove: those of a member clicked while in the plan. */
  @Output() public removeJobs: EventEmitter<string[]> = new EventEmitter();
  /** The party to put in place of the plan's: its members, with their names and stats. */
  @Output() public replaceParty: EventEmitter<JobToAdd[]> = new EventEmitter();
  /** Asks the page to open the parties in the settings. */
  @Output() public manageParties: EventEmitter<void> = new EventEmitter();

  parties: PartyStorage = { version: 1, parties: [] };
  /** The name of the party being saved from the plan; null when none is. */
  newPartyName: string | null = null;
  /** What saving or adding a party did, told to everyone. */
  partyStatus = "";

  @ViewChild("trigger", { read: ElementRef }) trigger?: ElementRef<HTMLElement>;
  @ViewChild("panel") panel?: ElementRef<HTMLElement>;

  private typed = "";
  private typedAt = 0;

  constructor(
    private visStorage: VisStorageService,
    @Inject(gameServiceToken) public gameService: IGameService,
    private storage: LocalStorageService,
    private translate: TranslateService
  ) {
    this.presenterManager = this.visStorage.presenter;
  }

  /** The saved party the panel shows. */
  get currentParty(): Party | undefined {
    return selectedParty(this.parties);
  }

  /** The jobs of the plan, its role slots too. */
  get planJobs(): PlanJob[] {
    return this.planJobsOf(this.visStorage.holders.jobs.getAll());
  }

  /** The jobs of the plan, as a party is saved from them: a role slot is no player's job. */
  get partyJobs(): PlanJob[] {
    return this.planJobsOf(this.visStorage.holders.jobs.getAll().filter(j => !j.job.slot));
  }

  private planJobsOf(jobs: readonly JobMap[]): PlanJob[] {
    const language = this.presenterManager.language;
    return jobs
      .slice()
      .sort((a, b) => (a.index || 0) - (b.index || 0))
      .map(j => ({ job: j.job.name, actorName: j.actorName || undefined, fullName: jobTile(j.job, language).fullName, stats: { ...j.stats } }));
  }

  /** The members of the party the panel shows, each with its main job and whether the plan has them. */
  get roster(): RosterTile[] {
    const party = this.currentParty;
    if (!party) {
      return [];
    }
    const language = this.presenterManager.language;
    const inPlan = membersInPlan(party.members, this.planJobs);
    return party.members.map(member => {
      const job = this.gameService.jobRegistry.getJob(member.mainJob);
      return { member, job: job ? jobTile(job, language) : undefined, inPlan: inPlan.has(member.id) };
    });
  }

  /** Whether the party has a member the plan does not. */
  get canAddParty(): boolean {
    return this.roster.some(t => !t.inPlan);
  }

  /** Whether the plan has a party to replace: else Add all does it. */
  get canReplaceParty(): boolean {
    return this.roster.length > 0 && this.visStorage.holders.jobs.getAll().length > 0;
  }

  /** Puts the party the panel shows in place of the plan's, as one step to undo. */
  replaceWithParty(): void {
    const party = this.currentParty;
    if (!party || !this.canReplaceParty) {
      return;
    }
    this.replaceParty.emit(jobsToAdd(party.members));
    this.lastAdded = null;
    this.partyStatus = this.translate.instant(marker("fightline.toolbar.addjob.party.replaced"), { name: party.name });
  }

  selectParty(party: Party): void {
    this.parties = { ...this.parties, selected: party.id };
    saveParties(this.storage, this.parties);
    this.newPartyName = null;
  }

  /** Adds the members the plan does not have yet. */
  addParty(): void {
    const missing = this.roster.filter(t => !t.inPlan).map(t => t.member);
    this.addRoster(missing);
  }

  /** A member the plan lacks is added; one it has is removed, with every job of theirs. */
  toggleMember(tile: RosterTile): void {
    if (!tile.inPlan) {
      this.addRoster([tile.member]);
      return;
    }
    const ids = jobsOfMember(tile.member, this.visStorage.holders.jobs.getAll()).map(j => j.id);
    if (ids.length === 0) {
      return;
    }
    this.removeJobs.emit(ids);
    this.lastAdded = null;
    this.partyStatus = this.translate.instant(marker("fightline.toolbar.addjob.party.removed"), { name: tile.member.name });
  }

  startSaveParty(): void {
    this.newPartyName = uniquePartyName(this.translate.instant(marker("fightline.toolbar.addjob.party.defaultName")), this.parties.parties);
    this.partyStatus = "";
    setTimeout(() => this.panel?.nativeElement.querySelector<HTMLInputElement>(".party-new input")?.select());
  }

  cancelSaveParty(): void {
    this.newPartyName = null;
  }

  /** Saves the plan's jobs as a new party, with their names and stats. */
  saveParty(): void {
    const name = (this.newPartyName || "").trim();
    const plan = this.partyJobs;
    if (!name || plan.length === 0) {
      return;
    }
    const party = partyFromPlan(name, plan);
    this.parties = { ...this.parties, parties: [...this.parties.parties, party], selected: party.id };
    saveParties(this.storage, this.parties);
    this.newPartyName = null;
    this.partyStatus = this.translate.instant(marker("fightline.toolbar.addjob.party.saved"), { name });
  }

  /** Saves the stats of the plan's jobs to the party the panel shows, and adds the players it lacks. */
  updateParty(): void {
    const party = this.currentParty;
    const plan = this.partyJobs;
    if (!party || plan.length === 0) {
      return;
    }
    const result = updatePartyFromPlan(party, plan);
    this.parties = { ...this.parties, parties: this.parties.parties.map(p => (p.id === party.id ? result.party : p)) };
    saveParties(this.storage, this.parties);
    this.partyStatus = this.translate.instant(marker("fightline.toolbar.addjob.party.updated"),
      { name: party.name, updated: result.updated, added: result.added });
  }

  manage(): void {
    this.open = false;
    this.manageParties.emit();
  }

  private addRoster(members: RosterMember[]): void {
    if (members.length === 0) {
      return;
    }
    this.addMembers.emit(jobsToAdd(members));
    this.lastAdded = null;
    this.partyStatus = this.translate.instant(marker("fightline.toolbar.addjob.party.added"), { count: members.length });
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
      const { jobRegistry } = this.gameService;
      this.columns = jobColumns(jobRegistry.getJobs(), this.presenterManager.language, jobRegistry.getSlots());
      this.lastAdded = null;
      this.typed = "";
      // another tab or the settings can have changed the parties since the panel was open
      this.parties = loadParties(this.storage);
      this.newPartyName = null;
      this.partyStatus = "";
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
    // letters typed in the name of a new party are the name, not a job to go to
    if ((event.target as HTMLElement | null)?.closest?.("input, textarea")) {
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

  trackParty(_: number, party: Party): string {
    return party.id;
  }

  trackRoster(_: number, tile: RosterTile): string {
    return tile.member.id;
  }

  private focusJob(job: JobTile): void {
    this.panel?.nativeElement.querySelector<HTMLElement>(`[data-job="${job.name}"]`)?.focus();
  }
}
