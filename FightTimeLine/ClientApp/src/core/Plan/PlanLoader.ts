import _ from "lodash";
import { ISettings } from "../../services/SettingsService";
import type { IJobRegistryService } from "../../services/jobregistry.service-interface";
import { AddBatchAttacksCommand } from "../commands/AddBatchAttacksCommand";
import { AddBossAttackCommand } from "../commands/AddBossAttackCommand";
import { AddDowntimeCommand } from "../commands/AddDowntimeCommand";
import { normalizeSequences } from "../AttackSequences";
import { RemoveBossAttackCommand } from "../commands/RemoveBossAttackCommand";
import { RemoveDownTimeCommand } from "../commands/RemoveDownTimeCommand";
import { SetBossCommand } from "../commands/SetBossCommand";
import { ImportController } from "../ImportController";
import * as M from "../Models";
import { readStats } from "../Parties";
import { Parser } from "../Parser";
import { readPlanNote } from "../PlanNotes";
import { IBossSerializeData, IFightSerializeData, IJobSerializeData } from "../SerializeController";
import { normalizePlanData } from "../Survival/AutoPlanSettings";
import { Command, ICommandData } from "../UndoRedo";
import { Utils } from "../Utils";
import { AbilityUseEditor } from "./AbilityUseEditor";
import { DerivedRows } from "./DerivedRows";
import { PartyEditor } from "./PartyEditor";
import { bossGroup, PlanContext } from "./PlanContext";
import { SurvivalOverlays } from "./SurvivalOverlays";
import { noUnreadJobs } from "./UnreadJobs";
import { ViewApplier } from "./ViewApplier";

/** Builds the plan from a saved fight, a boss template, a view preset or an FFLogs report. */
export class PlanLoader {
  constructor(
    private readonly ctx: PlanContext,
    private readonly party: PartyEditor,
    private readonly uses: AbilityUseEditor,
    private readonly derived: DerivedRows,
    private readonly view: ViewApplier,
    private readonly overlays: SurvivalOverlays
  ) {}

  /** Applies the view preset: its ability rows, its boss attacks and every view option. */
  loadPreset(preset: string, fightId?: string): void {
    const { presenter, holders } = this.ctx;
    const template = presenter.presets[preset];
    if (!template) {
      return;
    }
    presenter.selectedPreset = preset;
    presenter.loadTemplate(template, holders);
    this.view.applyFilter();
    this.view.applyView(presenter.view, true);
    holders.abilities.refresh();
    holders.jobs.refresh();
    holders.itemUsages.refresh();
    // a new or imported fight has no saved fight yet, only the id the page works under
    const id = fightId || this.ctx.data.fight?.id;
    if (id) {
      presenter.save(id);
    }
  }

  /** Puts the boss template's attacks and phases in place of the plan's, as one step to undo. */
  loadBoss(boss: M.IBoss): void {
    const { holders, idgen, history } = this.ctx;
    const loadData: IBossSerializeData = JSON.parse(boss.data);
    // a template saved without attacks or without phases has none of them; it is read
    // before anything is changed, so a template that cannot be read changes nothing
    const attacks = Array.isArray(loadData?.attacks) ? loadData.attacks : [];
    const downTimes = Array.isArray(loadData?.downTimes) ? loadData.downTimes : [];

    // which template the plan has is undone with its attacks
    const commands: Command[] = [new SetBossCommand(boss)];
    holders.bossAttacks.getAll().forEach((it) => commands.push(new RemoveBossAttackCommand(it.id, false)));
    holders.bossDownTime.getAll().forEach((it) => commands.push(new RemoveDownTimeCommand(it.id)));
    commands.push(
      new AddBatchAttacksCommand(
        attacks.map((it) => new AddBossAttackCommand(it.id || idgen.getNextId(M.EntryType.BossAttack), it.ability))
      )
    );

    let index = 1;
    for (const d of downTimes) {
      const nextId = d.id || idgen.getNextId(M.EntryType.BossDownTime);
      commands.push(
        new AddDowntimeCommand(
          nextId,
          {
            start: Utils.getDateFromOffset(d.start),
            startId: (index++).toString(),
            end: Utils.getDateFromOffset(d.end),
            endId: (index++).toString(),
          },
          d.color,
          d.comment,
          d.checkpoint === true
        )
      );
    }

    history.combineAndExecute(commands);

    this.derived.recalculateBossTargets();
    this.view.applyFilter();
  }

  /**
   * Builds the saved fight, then replays the commands made on top of it since. Building it is
   * not something to undo, nor sent to the other clients.
   */
  loadFight(fight: M.IFight, loadedData: IFightSerializeData, commands?: ICommandData[]): void {
    if (!fight) {
      return;
    }
    const { holders, history, data } = this.ctx;

    try {
      this.ctx.loading = true;
      history.pauseSending();

      data.fight = fight;
      data.importedFrom = loadedData?.importedFrom;
      this.overlays.reset();
      // off for a plan saved before the setting existed; a new plan's command turns it on
      holders.shieldsCarryOver = loadedData?.shieldsCarryOver === true;
      holders.fromPrivateReport = loadedData?.fromPrivateReport === true;
      holders.autoPlan = normalizePlanData(loadedData?.autoPlan);
      holders.sequences = normalizeSequences(loadedData?.sequences);
      holders.note = readPlanNote(loadedData?.note);
      holders.unreadJobs = noUnreadJobs();

      holders.jobs.clear();
      holders.abilities.clear();
      holders.itemUsages.clear();
      holders.heatMaps.clear();
      holders.bossTargets.clear();
      history.clear();

      if (loadedData?.boss) {
        holders.bossAttacks.clear();
        this.loadBoss(loadedData.boss);
        holders.bossAttacks.applyFilter(loadedData.filter.attacks);
      }

      // the plan can be another person's: jobs or uses that are no list are none
      if (Array.isArray(loadedData?.jobs)) {
        const registry = this.ctx.gameService.jobRegistry;
        // an entry that is no job at all is left out
        const saved = (loadedData.jobs as unknown[]).filter((j): j is IJobSerializeData => _.isPlainObject(j));
        const order = (j: IJobSerializeData) => (typeof j.order === "number" ? j.order : 0);
        saved.sort((a, b) => order(a) - order(b));
        // the rows as saved, for Save to put the jobs not shown back in theirs
        holders.unreadJobs.savedOrder = saved.map((j) => j.id).filter((id) => typeof id === "string");
        // a job is drawn below those added before it, and a lower order is higher up
        for (const j of saved) {
          // A job this version does not know (one added to the site later) is not shown, but kept as
          // it was read, so that Save does not delete it from the plan
          if (typeof j.name !== "string" || !registry.getJob(this.resolveSavedJobName(j.name))) {
            holders.unreadJobs.jobs.push(j);
            continue;
          }
          // the plan can be another person's: what is no name or no stats is as if it was not saved.
          // A plan saved before they were kept gets no name and the typical stats of the role
          const actorName = (typeof j.actorName === "string" && j.actorName) || null;
          const stats = _.isPlainObject(j.stats) ? readStats(j.stats) : undefined;
          this.party.addJob(j.id, this.resolveSavedJobName(j.name), actorName, j.pet, j.collapsed, false, stats);
        }
      }

      if (loadedData?.initialTarget) {
        const jobMap = holders.jobs.get(loadedData.initialTarget);
        if (jobMap) {
          this.party.switchInitialBossTarget(jobMap, false);
        }
      }

      // a job saved without an id has no uses: a use without a job is not one of its
      const unreadIds = new Set(holders.unreadJobs.jobs.map((j) => j.id).filter((id) => id !== undefined && id !== null));
      for (const a of Array.isArray(loadedData?.abilities) ? loadedData.abilities : []) {
        // a use of a job that is not shown is kept with that job
        if (_.isPlainObject(a) && unreadIds.has(a.job)) {
          holders.unreadJobs.abilities.push(a);
          continue;
        }
        if (a && a.name) {
          // fights saved by older versions hold the name in the saver's UI language
          const abilityMap =
            holders.abilities.getByParentAndAbility(a.job, a.name) ||
            holders.abilities.getByParentAndTranslatedAbility(a.job, a.name);
          if (abilityMap) {
            this.uses.addClassAbility(a.id, abilityMap, Utils.getDateFromOffset(a.start), true, a.settings);
          }
        }
      }

      commands?.forEach((c) => history.replay(c));

      this.derived.recalculateBossTargets();
    } finally {
      this.ctx.loading = false;
      // also when loading failed: what is done from here on has to reach the server
      history.resumeSending();
    }

    this.view.applyFilter();
    this.view.applyView(loadedData?.view, true);

    // Building the fight is not something to undo: undo is for what is done from here on.
    history.clear();
    // commands on top of the saved fight are changes nobody saved yet
    history.hasChanges = !!commands && commands.length > 0;
  }

  /** Imports the party, their uses and the boss attacks of the report's fight. */
  importFromFFLogs(key: string, parser: Parser): void {
    this.runImport(key, (importer, settings) => importer.buildImportCommand(settings, parser));
  }

  /** Imports only the boss attacks of the report's fight. */
  importAttacksFromFFLogs(key: string, parser: Parser): void {
    this.runImport(key, (importer, settings) => importer.buildImportBossAttacksCommand(settings, parser));
  }

  private runImport(key: string, build: (importer: ImportController, settings: ISettings) => Command): void {
    const { holders, idgen, gameService, settingsService, history, presenter } = this.ctx;
    try {
      this.ctx.data.importedFrom = key;
      this.ctx.loading = true;
      const importer = new ImportController(idgen, holders, gameService.jobRegistry);
      history.execute(build(importer, settingsService.load()));
    } catch (e) {
      console.error(e);
    } finally {
      holders.bossTargets.initialBossTarget = bossGroup;
      this.derived.recalculateBossTargets();
      this.ctx.loading = false;
      this.view.applyView(presenter.view, true);
      this.view.applyFilter();
    }
  }

  private resolveSavedJobName(name: string): string {
    return resolveSavedJobName(this.ctx.gameService.jobRegistry, name);
  }
}

/**
 * Fights saved before job names were serialized in English hold the name
 * translated to the UI language of whoever saved them (e.g. "KRG" for WAR).
 */
export function resolveSavedJobName(registry: IJobRegistryService, name: string): string {
  if (!name || registry.getJob(name)) {
    return name;
  }
  const job = registry.getJobs().find((j) => j.translation && Object.values(j.translation).includes(name));
  return job ? job.name : name;
}
