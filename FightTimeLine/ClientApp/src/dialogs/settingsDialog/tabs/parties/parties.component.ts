import { Component, ElementRef, Input, OnInit, ChangeDetectionStrategy } from "@angular/core";
import { TranslateService, TranslatePipe } from "@ngx-translate/core";
import { marker } from "@biesbjerg/ngx-translate-extract-marker";
import { GearPickerComponent, hpLine, PickedGear } from "../../../../components/gearPicker/gearPicker.component";
import { editedGear, planStatsOf } from "../../../../core/GearSet";
import { IJob, SupportedLanguages } from "../../../../core/Models";
import {
  createMember,
  createParty,
  MemberJob,
  Party,
  PartyMember,
  PartyStorage,
  removeMemberJob,
  selectedParty,
  uniquePartyName,
} from "../../../../core/Parties";
import { defaultStats } from "../../../../Jobs/FFXIV/defaults";
import { StatField, statGroups, StatKey } from "../../../character-dialog/character.model";
import { NzSpaceCompactItemDirective } from "ng-zorro-antd/space";
import { NzButtonComponent } from "ng-zorro-antd/button";
import { NzWaveDirective } from "ng-zorro-antd/core/wave";
import { ɵNzTransitionPatchDirective } from "ng-zorro-antd/core/transition-patch";
import { NzIconDirective } from "ng-zorro-antd/icon";
import { NzEmptyComponent } from "ng-zorro-antd/empty";
import { NzInputDirective } from "ng-zorro-antd/input";
import { FormsModule } from "@angular/forms";
import { NzPopconfirmDirective } from "ng-zorro-antd/popconfirm";
import { NzTooltipDirective } from "ng-zorro-antd/tooltip";
import { NzRadioComponent } from "ng-zorro-antd/radio";
import { NzSelectComponent, NzOptionComponent } from "ng-zorro-antd/select";
import { AmountInputComponent } from "../../../../components/amountInput/amountInput.component";
import { DecimalPipe, DatePipe } from "@angular/common";

/** A job as the section lists it. */
export interface JobOption {
  name: string;
  fullName: string;
  icon?: string;
  job: IJob;
}

/**
 * The parties of this browser: each party's members and the stats of each member's jobs. It
 * changes the working copy the settings dialog holds; the dialog's Save stores it.
 */
@Component({
    selector: "settingsDialogPartiesTab",
    templateUrl: "./parties.component.html",
    styleUrls: ["../settings-section.css", "./parties.component.css"],
    changeDetection: ChangeDetectionStrategy.Eager,
    imports: [AmountInputComponent, 
        GearPickerComponent,
        NzSpaceCompactItemDirective,
        NzButtonComponent,
        NzWaveDirective,
        ɵNzTransitionPatchDirective,
        NzIconDirective,
        NzEmptyComponent,
        NzInputDirective,
        FormsModule,
        NzPopconfirmDirective,
        NzTooltipDirective,
        NzRadioComponent,
        NzSelectComponent,
        NzOptionComponent,
        DecimalPipe,
        DatePipe,
        TranslatePipe,
    ],
})
export class SettingsDialogPartiesTabComponent implements OnInit {
  @Input({ required: true }) parties: PartyStorage;
  @Input({ required: true }) jobs: IJob[];
  @Input() language?: SupportedLanguages;

  jobOptions: JobOption[] = [];
  /** The member whose jobs are open for editing. */
  editing: string | null = null;
  newName = "";
  newJob: string | null = null;
  readonly gearLine = hpLine;
  private readonly fieldsByJob = new Map<string, StatField[]>();

  constructor(private translate: TranslateService, private element: ElementRef<HTMLElement>) {}

  ngOnInit(): void {
    this.jobOptions = (this.jobs || [])
      .slice()
      .sort((a, b) => a.role - b.role || this.fullName(a).localeCompare(this.fullName(b)))
      .map((job) => ({ name: job.name, fullName: this.fullName(job), icon: job.icon, job }));
  }

  get party(): Party | undefined {
    return selectedParty(this.parties);
  }

  select(party: Party): void {
    this.parties.selected = party.id;
    this.editing = null;
  }

  addParty(): void {
    const party = createParty(uniquePartyName(this.translate.instant(marker("fightline.toolbar.addjob.party.defaultName")), this.parties.parties));
    this.parties.parties.push(party);
    this.select(party);
    this.focus(".party-name-input");
  }

  removeParty(party: Party): void {
    this.parties.parties = this.parties.parties.filter((p) => p !== party);
    this.parties.selected = this.parties.parties[0]?.id;
  }

  /** An empty name is not kept: the party keeps the name it had. */
  rename(party: Party, name: string): void {
    const trimmed = (name || "").trim();
    if (trimmed) {
      party.name = trimmed;
    }
  }

  get canAddMember(): boolean {
    return !!this.newName.trim() && !!this.newJob;
  }

  addMember(): void {
    const party = this.party;
    if (!party || !this.canAddMember) {
      return;
    }
    const member = createMember(this.newName.trim(), this.newJob, {});
    party.members.push(member);
    this.newName = "";
    this.newJob = null;
    this.editing = member.id;
    // the new member's stats are what comes next: show them and start at the first
    setTimeout(() => {
      const open = this.element.nativeElement.querySelector<HTMLElement>(".member.open");
      open?.scrollIntoView?.({ block: "nearest" });
      open?.querySelector<HTMLInputElement>(".stat input")?.focus();
    });
  }

  removeMember(party: Party, member: PartyMember): void {
    party.members = party.members.filter((m) => m !== member);
    if (this.editing === member.id) {
      this.editing = null;
    }
  }

  toggleEdit(member: PartyMember): void {
    this.editing = this.editing === member.id ? null : member.id;
  }

  setName(member: PartyMember, name: string): void {
    const trimmed = (name || "").trim();
    if (trimmed) {
      member.name = trimmed;
    }
  }

  setServer(member: PartyMember, server: string): void {
    const trimmed = (server || "").trim();
    if (trimmed) {
      member.server = trimmed;
    } else {
      delete member.server;
    }
  }

  /** The member's jobs, the main one first. */
  memberJobs(member: PartyMember): string[] {
    return Object.keys(member.jobs).sort((a, b) => (a === member.mainJob ? -1 : b === member.mainJob ? 1 : 0));
  }

  /** The jobs a member does not have yet. */
  jobsToAdd(member: PartyMember): JobOption[] {
    return this.jobOptions.filter((o) => !member.jobs[o.name]);
  }

  addMemberJob(member: PartyMember, job: string): void {
    if (job && !member.jobs[job]) {
      member.jobs[job] = { stats: {}, source: "manual", updatedAt: Date.now() };
      if (!member.mainJob || !member.jobs[member.mainJob]) {
        member.mainJob = job;
      }
    }
  }

  removeMemberJob(party: Party, member: PartyMember, job: string): void {
    const changed = removeMemberJob(member, job);
    party.members = party.members.map((m) => (m === member ? changed : m));
  }

  setMainJob(member: PartyMember, job: string): void {
    member.mainJob = job;
  }

  /**
   * The fields of a job: tenacity for tanks only, as in the stats dialog. Made once per job: new
   * fields on every check made the template build its inputs again, and each new input asked
   * for another check, which froze the page as soon as a member was opened.
   */
  fields(job: string): StatField[] {
    let fields = this.fieldsByJob.get(job);
    if (!fields) {
      const option = this.option(job);
      fields = option ? statGroups(option.job.role).flatMap((g) => g.fields) : [];
      this.fieldsByJob.set(job, fields);
    }
    return fields;
  }

  /**
   * What an empty field stands for: the role's value when the member is added to a plan. Settings
   * has no plan, so it is the value of level 100; a plan of another level takes that level's.
   */
  placeholder(job: string, key: StatKey): string {
    const option = this.option(job);
    const value = option ? defaultStats(option.job, 100)[key] : undefined;
    return value === undefined ? this.translate.instant(marker("dialog.character.notSet")) : String(value);
  }

  /** A changed stat is the member's own from now on, and no longer what a gear set gave. */
  setStat(entry: MemberJob, key: StatKey, value: number | string | null): void {
    const number = typeof value === "number" && Number.isFinite(value) ? Math.max(0, Math.floor(value)) : null;
    if (entry.stats.gear && number !== (entry.stats[key] ?? null)) {
      entry.stats.gear = editedGear(entry.stats.gear);
    }
    if (number === null) {
      delete entry.stats[key];
    } else {
      entry.stats[key] = number;
    }
    entry.source = "manual";
    entry.updatedAt = Date.now();
  }

  /** Takes a gear set's stats for a job of the member. */
  setGear(entry: MemberJob, job: string, { set, source }: PickedGear): void {
    const option = this.option(job);
    if (option) {
      entry.stats = { ...planStatsOf(set, option.job.role, entry.stats), gear: source };
      entry.source = "manual";
      entry.updatedAt = Date.now();
    }
  }

  option(job: string): JobOption | undefined {
    return this.jobOptions.find((o) => o.name === job);
  }

  trackId(_: number, item: { id: string }): string {
    return item.id;
  }

  trackName(_: number, name: string): string {
    return name;
  }

  trackKey(_: number, item: { key: string }): string {
    return item.key;
  }

  trackOption(_: number, option: JobOption): string {
    return option.name;
  }

  private fullName(job: IJob): string {
    return (this.language && job.fullNameTranslation?.[this.language]) || job.fullName || job.name;
  }

  private focus(selector: string): void {
    setTimeout(() => this.element.nativeElement.querySelector<HTMLInputElement>(selector)?.select());
  }
}
