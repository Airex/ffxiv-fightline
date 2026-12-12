import { AfterViewInit, ChangeDetectionStrategy, ChangeDetectorRef, Component, Inject, OnDestroy, OnInit } from "@angular/core";
import { FormsModule } from "@angular/forms";
import { marker } from "@biesbjerg/ngx-translate-extract-marker";
import { TranslatePipe, TranslateService } from "@ngx-translate/core";
import { NzButtonComponent } from "ng-zorro-antd/button";
import { NzCheckboxComponent } from "ng-zorro-antd/checkbox";
import { ɵNzTransitionPatchDirective } from "ng-zorro-antd/core/transition-patch";
import { NzWaveDirective } from "ng-zorro-antd/core/wave";
import { NzIconDirective } from "ng-zorro-antd/icon";
import { NzInputDirective, NzInputPrefixDirective, NzInputWrapperComponent } from "ng-zorro-antd/input";
import { NZ_MODAL_DATA, NzModalFooterDirective, NzModalRef } from "ng-zorro-antd/modal";
import { NzPopconfirmDirective } from "ng-zorro-antd/popconfirm";
import { NzSpaceCompactItemDirective } from "ng-zorro-antd/space";
import { NzSpinComponent } from "ng-zorro-antd/spin";
import { NzTooltipDirective } from "ng-zorro-antd/tooltip";
import { Subscription } from "rxjs";
import { first } from "rxjs/operators";
import { KnownAttackComponent } from "../../components/knownAttack/knownAttack.component";
import { CATALOG_LIMITS, catalogAttacksOf, catalogProblem, knownOf, MAX_PICKED, missingFrom, withAttack } from "../../core/AttackCatalogs";
import { ICatalogAttack } from "../../core/AttackCatalogs";
import { KnownAttack } from "../../core/AttackLibrary";
import { formatSeconds } from "../../core/AttackRepeat";
import {
  CatalogSequence,
  catalogSequenceOf,
  missingSequences,
  sequenceLength,
  sequenceNamed,
  withCatalogSequence,
} from "../../core/AttackSequences";
import { Encounter } from "../../core/FFLogs";
import { CustomScrollDirective } from "../../helpers/customScroll.directive";
import { AttackCatalogService } from "../../services/AttackCatalogService";
import { IAuthenticationService } from "../../services/authentication/authentication.service-interface";
import { authenticationServiceToken } from "../../services/authentication/authentication.service-provider";
import { DialogService } from "../../services/DialogService";
import { IFightService } from "../../services/fight/fight.service-interface";
import { fightServiceToken } from "../../services/fight/fight.service-provider";
import { IGameService } from "../../services/game.service-interface";
import { gameServiceToken } from "../../services/game.service-provider";
import { ScreenNotificationsService } from "../../services/ScreenNotificationsService";
import { filterZones, findEncounter, raidZones, ZoneGroup } from "../bossTemplatesDialog/bossTemplates.model";
import { bossIconUrl } from "../ffLogsImportDialog/ffLogsImport.model";
import {
  AttackCatalogsData,
  CatalogDraft,
  CatalogRow,
  copyOf,
  draftFromPlan,
  draftOf,
  filterCatalogs,
  sameDraft,
  saveProblem,
  toCatalog,
  toCatalogRows,
} from "./attackCatalogs.model";

export type LoadState = "none" | "loading" | "loaded" | "error";

/** The boss whose catalogs are shown. Its name comes with the zones, after the catalogs. */
export interface CatalogBoss {
  id: number;
  name: string;
  zone: string;
}

/**
 * The catalogs of boss attacks of the plan's boss. A tick picks a catalog: its attacks are then
 * offered where an attack is added, in every plan of that boss, on this device. The user makes
 * a catalog from the plan's attacks, changes their own, and saves a copy of somebody else's.
 * A plan without a boss chooses one first, as catalogs are kept by boss.
 */
@Component({
  selector: "attackCatalogsDialog",
  templateUrl: "./attackCatalogsDialog.component.html",
  styleUrls: ["./attackCatalogsDialog.component.css"],
  changeDetection: ChangeDetectionStrategy.Eager,
  imports: [
    CustomScrollDirective,
    FormsModule,
    KnownAttackComponent,
    NzButtonComponent,
    NzCheckboxComponent,
    NzIconDirective,
    NzInputDirective,
    NzInputPrefixDirective,
    NzInputWrapperComponent,
    NzModalFooterDirective,
    NzPopconfirmDirective,
    NzSpaceCompactItemDirective,
    NzSpinComponent,
    NzTooltipDirective,
    NzWaveDirective,
    TranslatePipe,
    ɵNzTransitionPatchDirective,
  ],
})
export class AttackCatalogsDialogComponent implements OnInit, AfterViewInit, OnDestroy {
  readonly bossIconUrl = bossIconUrl;
  readonly maxPicked = MAX_PICKED;

  boss: CatalogBoss | null = null;
  /** The list of bosses is shown to choose another one: the boss chosen was not the right one. */
  choosing = false;

  zonesState: LoadState = "loading";
  /** The zones the search leaves, for a plan that has to choose its boss. */
  zones: ZoneGroup[] = [];
  bossQuery = "";

  listState: LoadState = "none";
  /** The catalogs the search leaves. */
  rows: CatalogRow[] = [];
  query = "";

  detailState: LoadState = "none";
  /** The catalog that is shown: one of the list, a new one or a copy that is not saved yet. */
  draft: CatalogDraft | null = null;
  /** Its attacks as the list shows them. */
  attacks: KnownAttack[] = [];
  /** How many attacks of the plan the catalog shown lacks. */
  missing = 0;
  /** How many sequences of the plan the catalog shown lacks. */
  missingRuns = 0;
  saving = false;
  removing = false;
  /** Why the last save did not happen, as the end of a text key. */
  problem: string | null = null;

  private allZones: ZoneGroup[] = [];
  private allRows: CatalogRow[] = [];
  /** The catalog shown as it is on the server: what Save would change is told against it. */
  private stored: CatalogDraft | null = null;
  private zonesSubscription?: Subscription;
  private listSubscription?: Subscription;
  private detailSubscription?: Subscription;

  constructor(
    private dialogRef: NzModalRef<AttackCatalogsDialogComponent, void>,
    @Inject(NZ_MODAL_DATA) public data: AttackCatalogsData,
    @Inject(fightServiceToken) private fights: IFightService,
    @Inject(gameServiceToken) private game: IGameService,
    @Inject(authenticationServiceToken) private auth: IAuthenticationService,
    private catalogs: AttackCatalogService,
    private dialogs: DialogService,
    private notification: ScreenNotificationsService,
    private translate: TranslateService,
    // the modal container is OnPush: an answer of the server is drawn once this view is marked
    private cdr: ChangeDetectorRef
  ) {}

  ngOnInit(): void {
    if (this.data.bossRef) {
      // the catalogs need only the id of the boss: they do not wait for the zones, which name it
      this.boss = { id: this.data.bossRef, name: "", zone: "" };
      this.loadList();
    }
    this.loadZones();
  }

  ngAfterViewInit(): void {
    this.focus(this.boss ? "attack-catalogs-search" : "attack-catalogs-boss");
  }

  ngOnDestroy(): void {
    this.zonesSubscription?.unsubscribe();
    this.listSubscription?.unsubscribe();
    this.detailSubscription?.unsubscribe();
  }

  get signedIn(): boolean {
    return !!this.auth.authenticated;
  }

  // ---------------------------------------------------------------- the boss

  loadZones(): void {
    this.zonesSubscription?.unsubscribe();
    this.zonesState = "loading";
    this.zonesSubscription = this.game.dataService.getZones().pipe(first()).subscribe({
      next: (zones) => {
        this.allZones = raidZones(zones);
        this.zonesState = "loaded";
        const found = this.boss && findEncounter(this.allZones, this.boss.id);
        if (found) {
          this.boss = { id: found.encounter.id, name: found.encounter.name, zone: found.zone.name };
        }
        this.applyBossQuery();
        this.cdr.markForCheck();
      },
      error: (error) => {
        console.error(error);
        this.zonesState = "error";
        this.cdr.markForCheck();
      },
    });
  }

  onBossQuery(query: string): void {
    this.bossQuery = query;
    this.applyBossQuery();
  }

  /** Whether the list of bosses is shown: for a plan without a boss, and to choose another one. */
  get pickingBoss(): boolean {
    return !this.boss || this.choosing;
  }

  /** Shows the list of bosses again, after asking when the catalog shown would lose changes. */
  async changeBoss(): Promise<void> {
    if (!(await this.mayLeave())) {
      return;
    }
    this.choosing = true;
    this.onBossQuery("");
    this.cdr.markForCheck();
    this.focus("attack-catalogs-boss");
  }

  /** Back to the catalogs of the boss the plan has. */
  keepBoss(): void {
    this.choosing = false;
    this.focus("attack-catalogs-search");
  }

  /** This one becomes the boss of the plan, and its catalogs are listed. */
  chooseBoss(zone: ZoneGroup, encounter: Encounter): void {
    this.choosing = false;
    if (this.boss?.id === encounter.id) {
      this.focus("attack-catalogs-search");
      return;
    }
    this.boss = { id: encounter.id, name: encounter.name, zone: zone.name };
    this.data.setBoss(encounter.id);
    // the catalog shown was of the boss before
    this.detailSubscription?.unsubscribe();
    this.problem = null;
    this.setDraft(null, null);
    this.detailState = "none";
    this.allRows = [];
    this.query = "";
    this.applyQuery();
    this.loadList();
    this.focus("attack-catalogs-search");
  }

  private applyBossQuery(): void {
    this.zones = filterZones(this.allZones, this.bossQuery);
  }

  // ---------------------------------------------------------------- the list

  /** Loads the catalogs of the boss. Also what Try again does. */
  loadList(keep?: string): void {
    const boss = this.boss;
    if (!boss) {
      return;
    }
    this.listSubscription?.unsubscribe();
    this.listState = "loading";
    this.listSubscription = this.fights.getCatalogs(boss.id, false).subscribe({
      next: (summaries) => {
        this.allRows = toCatalogRows(summaries, this.catalogs.picked(boss.id));
        this.listState = "loaded";
        this.applyQuery();
        // the first one is shown, so the dialog opens on attacks and not on an empty half
        const row = this.allRows.find((r) => r.id === keep) || (!this.draft ? this.allRows[0] : null);
        if (row && row.id !== this.draft?.id) {
          this.show(row);
        }
        this.cdr.markForCheck();
      },
      error: (error) => {
        console.error(error);
        this.listState = "error";
        this.cdr.markForCheck();
      },
    });
  }

  onQuery(query: string): void {
    this.query = query;
    this.applyQuery();
  }

  get pickedCount(): number {
    return this.allRows.filter((r) => r.picked).length;
  }

  /** Offers the attacks of the catalog where an attack is added, or stops offering them. */
  togglePick(row: CatalogRow): void {
    const boss = this.boss;
    if (!boss) {
      return;
    }
    const on = !row.picked;
    if (on && this.pickedCount >= MAX_PICKED) {
      this.notification.warn(this.translate.instant(marker("dialog.attackCatalogs.tooManyPicked"), { count: MAX_PICKED }), 4000);
      return;
    }
    const picked = this.catalogs.setPicked(boss.id, row.id, on);
    this.allRows = this.allRows.map((r) => ({ ...r, picked: picked.includes(r.id) }));
    this.applyQuery();
    if (on) {
      // read now, so the next attack added has them at once
      this.catalogs.sources(boss.id);
    }
  }

  private applyQuery(): void {
    this.rows = filterCatalogs(this.allRows, this.query);
  }

  // ---------------------------------------------------------------- the catalog shown

  /** Whether the catalog shown has changes that are not saved. A new one always has. */
  get dirty(): boolean {
    return !!this.draft && this.draft.mine && (!this.draft.id || !sameDraft(this.draft, this.stored));
  }

  /** A catalog of the list was clicked: it is shown, after asking when the one shown would lose changes. */
  async select(row: CatalogRow): Promise<void> {
    if (row.id === this.draft?.id || !(await this.mayLeave())) {
      return;
    }
    this.show(row);
    this.cdr.markForCheck();
  }

  /** Loads the catalog and shows it. Also what Try again does. */
  show(row: { id: string }): void {
    this.detailSubscription?.unsubscribe();
    this.problem = null;
    this.setDraft({ id: row.id, name: "", isPrivate: false, owner: "", mine: false, attacks: [], sequences: [] }, null);
    this.detailState = "loading";
    this.detailSubscription = this.fights.getCatalog(row.id).subscribe({
      next: (catalog) => {
        const draft = draftOf(catalog);
        this.setDraft(draft, draftOf(catalog));
        this.detailState = "loaded";
        if (this.boss && this.catalogs.picked(this.boss.id).includes(catalog.id)) {
          // a picked catalog is offered as it is now
          this.catalogs.remember(catalog);
        }
        this.cdr.markForCheck();
      },
      error: (error) => {
        console.error(error);
        this.detailState = "error";
        this.cdr.markForCheck();
      },
    });
  }

  /** Try again, for a catalog that could not be read. */
  retry(): void {
    if (this.draft?.id) {
      this.show({ id: this.draft.id });
    }
  }

  /** The names of the user's catalogs of the boss: a new one gets another. */
  private get myNames(): string[] {
    return this.allRows.filter((r) => r.mine).map((r) => r.name);
  }

  get canMake(): boolean {
    return this.signedIn && !!this.boss && (this.data.planAttacks.some((a) => (a.name || "").trim()) || this.planSequences.length > 0);
  }

  /** The plan's sequences; none for a caller that knows of none. */
  private get planSequences(): CatalogSequence[] {
    return (this.data.planSequences || []).map(catalogSequenceOf);
  }

  /** A catalog of the plan's attacks, to name and save. */
  async newFromPlan(): Promise<void> {
    if (!this.canMake || !(await this.mayLeave())) {
      return;
    }
    this.detailSubscription?.unsubscribe();
    this.problem = null;
    const name = this.boss.name || this.translate.instant(marker("dialog.attackCatalogs.defaultName"));
    this.setDraft(draftFromPlan(name, this.myNames, this.data.planAttacks, this.data.planSequences || []), null);
    this.detailState = "loaded";
    this.cdr.markForCheck();
    this.focus("attack-catalogs-name", true);
  }

  /** Somebody's catalog as the user's own, to change and save. */
  copy(): void {
    if (!this.draft || !this.signedIn) {
      return;
    }
    this.problem = null;
    this.setDraft(copyOf(this.draft, this.myNames), null);
    this.focus("attack-catalogs-name", true);
  }

  /** Whether the catalog shown takes another attack. */
  get canAddAttack(): boolean {
    return !!this.draft?.mine && this.draft.attacks.length < CATALOG_LIMITS.attacks;
  }

  /** The tags the attack dialog offers: those the plan and the catalog shown use. */
  private get tags(): string[] {
    const used = [...this.data.planAttacks, ...(this.draft?.attacks || [])].flatMap((a) => a.tags || []);
    return [...new Set(used)].sort((a, b) => a.localeCompare(b));
  }

  /** Opens the attack dialog on an attack of the user's catalog and takes what it returns. */
  async editAttack(index: number): Promise<void> {
    const draft = this.draft;
    if (!draft?.mine || !draft.attacks[index]) {
      return;
    }
    const changed = await this.dialogs.openCatalogAttack(draft.attacks[index], { tags: this.tags, planAttacks: [] });
    this.take(draft, changed, index);
  }

  /** An attack that is in no plan: the attack dialog, on nothing. Its name offers the plan's attacks. */
  async newAttack(): Promise<void> {
    const draft = this.draft;
    if (!draft || !this.canAddAttack) {
      return;
    }
    const added = await this.dialogs.openCatalogAttack(null, { tags: this.tags, planAttacks: this.data.planAttacks });
    this.take(draft, added);
  }

  /** Puts what the attack dialog returned into the catalog, unless another catalog is shown by now. */
  private take(draft: CatalogDraft, attack: ICatalogAttack | undefined, index?: number): void {
    if (!attack || draft !== this.draft) {
      return;
    }
    const result = withAttack(draft.attacks, attack, index);
    draft.attacks = result.attacks;
    this.problem = null;
    this.refreshAttacks();
    if (result.replaced) {
      // the catalog had this attack already: it has it once
      this.notification.info(this.translate.instant(marker("dialog.attackCatalogs.merged"), { name: attack.name }), 4000);
    }
    this.cdr.markForCheck();
  }

  removeAttack(index: number): void {
    if (!this.draft?.mine) {
      return;
    }
    this.draft.attacks = this.draft.attacks.filter((_, i) => i !== index);
    this.refreshAttacks();
  }

  /** Adds the attacks of the plan that the catalog does not have. */
  addMissing(): void {
    if (!this.draft?.mine) {
      return;
    }
    this.draft.attacks = [...this.draft.attacks, ...missingFrom(this.draft.attacks, catalogAttacksOf(this.data.planAttacks))];
    this.refreshAttacks();
  }

  // ---------------------------------------------------------------- its sequences

  /** Whether the catalog shown takes another sequence. */
  get canAddSequence(): boolean {
    return !!this.draft?.mine && this.draft.sequences.length < CATALOG_LIMITS.sequences;
  }

  /** How long the sequence is, from its first attack to its last: "0:42". */
  lengthOf(sequence: CatalogSequence): string {
    return formatSeconds(sequenceLength(sequence));
  }

  /** The names of its attacks in their order, each once. */
  namesOf(sequence: CatalogSequence): string {
    return [...new Set(sequence.attacks.map((a) => a.attack.name))].join(", ");
  }

  /** Opens the dialog of a sequence of the user's catalog, or of a new one without a place, and takes what it returns. */
  async editSequence(index?: number): Promise<void> {
    const draft = this.draft;
    const current = index === undefined ? null : draft?.sequences[index];
    if (!draft?.mine || (index !== undefined && !current) || (index === undefined && !this.canAddSequence)) {
      return;
    }
    const others = draft.sequences.filter((s) => s !== current);
    const result = await this.dialogs.openAttackSequence({
      // the dialog works on a sequence with an id: a catalog tells its sequences apart by name
      sequence: { id: "catalog", name: current?.name || "", attacks: current ? [...current.attacks] : [] },
      isNew: !current,
      others,
      room: this.canAddSequence,
      // a catalog has no players: an attack hits groups
      players: [],
      editAttack: (attack) =>
        this.dialogs.openCatalogAttack(attack, { tags: this.tags, planAttacks: attack ? [] : this.data.planAttacks }),
    });
    if (!result || draft !== this.draft) {
      return;
    }
    const sequence = catalogSequenceOf(result);
    // in its own place; another one that has its name is replaced by it
    const named = sequenceNamed(others, sequence.name);
    const kept = draft.sequences.filter((s) => s !== named);
    draft.sequences = current ? kept.map((s) => (s === current ? sequence : s)) : withCatalogSequence(kept, sequence);
    this.problem = null;
    this.refreshAttacks();
    this.cdr.markForCheck();
  }

  removeSequence(index: number): void {
    if (!this.draft?.mine) {
      return;
    }
    this.draft.sequences = this.draft.sequences.filter((_, i) => i !== index);
    this.refreshAttacks();
  }

  /** Adds the sequences of the plan that the catalog does not have, as far as it has room. */
  addMissingSequences(): void {
    const draft = this.draft;
    if (!draft?.mine) {
      return;
    }
    const room = Math.max(0, CATALOG_LIMITS.sequences - draft.sequences.length);
    draft.sequences = [...draft.sequences, ...missingSequences(draft.sequences, this.planSequences).slice(0, room)];
    this.refreshAttacks();
  }

  async save(): Promise<void> {
    const draft = this.draft;
    const boss = this.boss;
    if (!draft?.mine || !boss || this.saving) {
      return;
    }
    this.problem = catalogProblem(draft.name, draft.attacks, draft.sequences);
    if (this.problem) {
      this.focus("attack-catalogs-name");
      return;
    }
    // attacks of a report that is not public on FFLogs, about to be listed for everyone
    const publishes = !draft.isPrivate && (!this.stored || this.stored.isPrivate);
    if (publishes && this.data.fromPrivateReport) {
      const ok = await this.dialogs.confirm(
        marker("dialog.attackCatalogs.privateReport.title"),
        marker("dialog.attackCatalogs.privateReport.text"),
        marker("dialog.attackCatalogs.privateReport.ok")
      );
      if (!ok) {
        return;
      }
    }

    this.saving = true;
    this.cdr.markForCheck();
    this.fights.saveCatalog(toCatalog(draft, this.game.name, boss.id)).subscribe({
      next: (saved) => {
        this.saving = false;
        this.setDraft(draftOf({ ...saved, mine: true }), draftOf({ ...saved, mine: true }));
        // a picked catalog is offered as it was saved
        this.catalogs.remember(saved);
        this.notification.success(this.translate.instant(marker("dialog.attackCatalogs.saved"), { name: saved.name }));
        this.loadList(saved.id);
        this.cdr.markForCheck();
      },
      error: (error) => {
        console.error(error);
        this.saving = false;
        this.problem = saveProblem(error);
        this.cdr.markForCheck();
      },
    });
  }

  /** Removes the catalog shown from the server. Asked first, by the button. */
  remove(): void {
    const draft = this.draft;
    const boss = this.boss;
    if (!draft?.id || !boss || this.removing) {
      return;
    }
    this.removing = true;
    this.fights.removeCatalogs([draft.id]).subscribe({
      next: () => {
        this.removing = false;
        this.catalogs.forget(boss.id, draft.id);
        this.notification.info(this.translate.instant(marker("dialog.attackCatalogs.removed"), { name: draft.name }));
        this.setDraft(null, null);
        this.detailState = "none";
        this.loadList();
        this.cdr.markForCheck();
      },
      error: (error) => {
        console.error(error);
        this.removing = false;
        this.notification.error(this.translate.instant(marker("dialog.attackCatalogs.removeFailed")));
        this.cdr.markForCheck();
      },
    });
  }

  /** Whether the row of the list may be removed by this user: their own, or any for an administrator. */
  get canRemove(): boolean {
    const id = this.draft?.id;
    return !!id && !!this.allRows.find((r) => r.id === id)?.canRemove;
  }

  async close(): Promise<void> {
    if (await this.mayLeave()) {
      this.dialogRef.destroy();
    }
  }

  hideImage(event: Event): void {
    (event.target as HTMLElement).style.visibility = "hidden";
  }

  trackById(_: number, item: { id: number | string }): number | string {
    return item.id;
  }

  /** Asks before changes that are not saved are dropped. True when there are none, or the user agrees. */
  private mayLeave(): Promise<boolean> {
    if (!this.dirty) {
      return Promise.resolve(true);
    }
    return this.dialogs.confirm(
      marker("dialog.attackCatalogs.discard.title"),
      marker("dialog.attackCatalogs.discard.text"),
      marker("dialog.attackCatalogs.discard.ok")
    );
  }

  private setDraft(draft: CatalogDraft | null, stored: CatalogDraft | null): void {
    this.draft = draft;
    this.stored = stored;
    this.refreshAttacks();
  }

  private refreshAttacks(): void {
    const attacks = this.draft?.attacks || [];
    this.attacks = knownOf(attacks);
    this.missing = this.draft?.mine ? missingFrom(attacks, catalogAttacksOf(this.data.planAttacks)).length : 0;
    this.missingRuns = this.draft?.mine ? missingSequences(this.draft.sequences, this.planSequences).length : 0;
  }

  private focus(id: string, select = false): void {
    setTimeout(() => {
      const el = document.getElementById(id) as HTMLInputElement | null;
      el?.focus?.();
      if (select) {
        el?.select?.();
      }
    });
  }
}
