import { getTimeGoodAbilityToUse } from "../../core/Defensives/functions";
import { baseHeal } from "../../core/Defensives/jobValues";
import { Stampable } from "../../core/AttackSequences";
import { FightTimeLineController } from "../../core/FightTimeLineController";
import { Holders } from "../../core/Holders";
import { loadParties, saveParties, setMemberJob, updateMember } from "../../core/Parties";
import { PresenterManager } from "../../core/PresentationManager";
import { targetSettings } from "../../core/Survival/FixSuggestions";
import { partyChoices } from "../../dialogs/character-dialog/character.model";
import { defaultStats } from "../../Jobs/FFXIV/defaults";
import { DialogService, LocalStorageService } from "../../services";
import { DispatcherPayloads, DispatcherService } from "../../services/dispatcher.service";

/** What the side panel's selection events need of a page that shows a plan. */
export interface PlanSelectionHost {
  controller(): FightTimeLineController;
  holders: Holders;
  /** Shows these attacks or ability uses as the ones selected. */
  show(kind: "attacks" | "abilities", ids: string[]): void;
}

/**
 * The events both pages of a plan answer the same way: a click on an attack, on all attacks
 * like it or on an ability use selects them; a click on an available ability adds a use of it.
 */
export function bindSelectionEvents(dispatcher: DispatcherService<DispatcherPayloads>, host: PlanSelectionHost): void {
  dispatcher.on("similarClick").subscribe((id) => host.show("attacks", [id]));
  dispatcher.on("similarAllClick").subscribe((ids) => host.show("attacks", ids));
  dispatcher.on("abilityClick").subscribe((id) => host.show("abilities", [id]));
  dispatcher.on("availAbilityClick").subscribe(({ abilityMap, attackId, target }) => {
    const attack = host.holders.bossAttacks.get(attackId);
    const at = getTimeGoodAbilityToUse(host.holders, abilityMap, attack);
    host.controller().uses.addClassAbility(null, abilityMap, at, false, targetSettings(target));
  });
}

/** What the timeline page gives for the side panel's edit events. */
export interface PlanEventsHost extends PlanSelectionHost {
  presenter: PresenterManager;
  dialogService: DialogService;
  storage: LocalStorageService;
  /** Keeps how the plan looks on this device (hidden and compact rows), under the page's fight. */
  savePresenter(): void;
  /** Shows this in the side panel; null closes what it shows. */
  setSidePanel(data: unknown): void;
  /** The user's settings changed: colours, close calls. */
  settingsChanged(): void;
  /** Copy & Paste becomes the tool in use, after attacks were copied. */
  startPasting(): void;
  /** Arms the attack, or the sequence, for the Stamp tool and turns the tool on; with none, turns it off. */
  armStamp(known: Stampable | null): void;
  /** Marks these boss attacks on the timeline, and no others. */
  markAttacks(ids: string[]): void;
  openAttackCatalogs(): void;
  updateFilter(): void;
  updateView(): void;
  openTable(template: string): void;
  /** Opens the cheat sheet of the job with this id in a new tab. */
  openCheatSheet(jobId: string): void;
  /** Opens the dialog that gives the player of this job another one. */
  changeJob(jobId: string): void;
}

/**
 * The events of the side panel on the timeline page: each changes the plan through the
 * controller (as one step to undo) or how it looks, and closes or keeps the panel.
 */
export function bindPlanEvents(dispatcher: DispatcherService<DispatcherPayloads>, host: PlanEventsHost): void {
  const plan = () => host.controller();
  bindSelectionEvents(dispatcher, host);

  dispatcher.on("openTable").subscribe((template) => host.openTable(template));
  dispatcher.on("openCheatSheet").subscribe((jobId) => host.openCheatSheet(jobId));
  dispatcher.on("updateSettings").subscribe(() => host.settingsChanged());
  dispatcher.on("updateFilter").subscribe(() => host.updateFilter());
  dispatcher.on("updateView").subscribe(() => host.updateView());

  // boss attacks
  dispatcher.on("attacksSetColor").subscribe(({ ids, color }) => plan().attacks.setAttacksColor(ids, color));
  dispatcher.on("toggleAttackPin").subscribe((id) => plan().attacks.toggleBossAttackPin(id));
  dispatcher.on("setAttackHit").subscribe((v) => plan().attacks.setAttackHit(v.attackId, v.hit));
  dispatcher.on("setNotHealed").subscribe((v) => plan().attacks.setNotHealed(v.attackId, [v.jobId], v.notHealed));
  dispatcher.on("attackCopy").subscribe((ids) => {
    plan().attacks.copy(ids);
    host.startPasting();
  });
  dispatcher.on("attackEdit").subscribe((id) => plan().attacks.updateBossAttack(id));
  dispatcher.on("attacksEditAll").subscribe((ids) => plan().attacks.updateBossAttacks(ids));
  // the copies are shown selected: what was added is seen, and is removed or coloured at once
  dispatcher.on("attacksRepeat").subscribe((ids) => plan().attacks.repeatBossAttacks(ids, (added) => host.show("attacks", added)));

  // sequences of boss attacks
  dispatcher.on("sequenceSave").subscribe((ids) => plan().attacks.saveAsSequence(ids));
  dispatcher.on("sequenceEdit").subscribe((id) => plan().attacks.editSequence(id));
  dispatcher.on("sequenceRemove").subscribe((id) => plan().attacks.removeSequence(id));
  dispatcher.on("sequenceKeep").subscribe((sequence) => plan().attacks.keepSequence(sequence));

  // the attack palette
  dispatcher.on("paletteArm").subscribe((known) => host.armStamp(known));
  dispatcher.on("paletteMark").subscribe((ids) => host.markAttacks(ids));
  dispatcher.on("attackCatalogsOpen").subscribe(() => host.openAttackCatalogs());
  dispatcher.on("attacksRemove").subscribe((ids) => plan().items.handleDelete(ids));

  // jobs
  dispatcher.on("changeJobStats").subscribe((v) => plan().party.setJobStats(v.id, v.data));
  dispatcher.on("editJobStats").subscribe((id) => editJobStats(host, id));
  dispatcher.on("changeJob").subscribe((id) => host.changeJob(id));
  dispatcher.on("removeJob").subscribe((id) => {
    plan().party.removeJob(id);
    host.setSidePanel(null);
  });
  dispatcher.on("fillJob").subscribe((id) => plan().history.combineAndExecute(plan().uses.fillJob(id)));
  dispatcher.on("toggleJobCompactView").subscribe((id) => {
    plan().view.toggleJobCompactView(id);
    plan().view.applyFilter();
    host.savePresenter();
  });

  // ability rows and uses
  dispatcher.on("abilitySaveSettings").subscribe((v) => plan().uses.updateAbilitySettings(v.id, v.settings));
  dispatcher.on("hideJobAbility").subscribe((id) => {
    plan().view.hideAbility(id);
    host.setSidePanel(null);
    host.savePresenter();
  });
  dispatcher.on("clearJobAbility").subscribe((id) => {
    plan().items.clearAbility(id);
    host.setSidePanel(null);
  });
  dispatcher.on("fillJobAbility").subscribe((id) => plan().history.combineAndExecute(plan().uses.fillAbility(id)));
  dispatcher.on("jobAbilityRestoreAll").subscribe((jobId) => {
    const hidden = [...host.presenter.jobFilter(jobId).abilityHidden];
    // the player had another job: what was hidden of it is kept for when an undo brings it back
    hidden
      .map((name) => host.holders.abilities.getByParentAndAbility(jobId, name))
      .filter((row) => !!row)
      .forEach((row) => plan().view.showAbility(row.id));
    host.savePresenter();
  });
  dispatcher.on("jobAbilityRestore").subscribe((id) => {
    plan().view.showAbility(id);
    host.savePresenter();
  });
  dispatcher.on("toggleJobAbilityCompactView").subscribe((id) => {
    plan().view.toggleCompactViewAbility(id);
    host.savePresenter();
  });
  dispatcher.on("abilitiesRemove").subscribe((ids) => plan().items.handleDelete(ids));

  // phases
  dispatcher.on("downTimeColor").subscribe((v) => plan().downtimes.setDownTimeColor(v.id, v.color));
  dispatcher.on("downtimeComment").subscribe((v) => plan().downtimes.setDownTimeComment(v.id, v.comment));
  dispatcher.on("downtimeCheckpoint").subscribe((v) => plan().downtimes.setDownTimeCheckpoint(v.id, v.checkpoint));
  dispatcher.on("downtimeRemove").subscribe((id) => {
    plan().downtimes.removeDownTime(id);
    host.setSidePanel(null);
  });
  dispatcher.on("selectDowntimes").subscribe((id) => host.setSidePanel({ items: [id] }));

  // the plan's notes
  dispatcher.on("planNote").subscribe((text) => plan().setPlanNote(text));
}

/**
 * The dialog of a job's stats: what it changes is one step to undo; the stats can also be
 * kept for a member of a saved party.
 */
function editJobStats(host: PlanEventsHost, id: string): void {
  const job = host.holders.jobs.get(id);
  if (!job) {
    return;
  }
  const level = host.holders.level || 100;
  host.dialogService
    .openCharacterDialog({
      stats: { ...job.stats },
      defaults: defaultStats(job.job, level),
      job: {
        icon: job.job.icon,
        name: job.job.name,
        title: job.actorName || job.fullName,
        subtitle: job.actorName ? job.fullName : undefined,
        role: job.job.role,
        slot: !!job.job.slot,
      },
      level,
      estimate: (stats) => baseHeal(job, stats, level),
      // saved parties have no role slots: there are no stats to take from a member or save to one
      party: job.job.slot ? undefined : partyChoices(loadParties(host.storage), job.job.name, job.actorName),
    })
    .then((result) => {
      if (!result) {
        return;
      }
      if (result.changed) {
        host.controller().party.setJobStats(id, result.stats);
      }
      if (result.saveTo) {
        const parties = updateMember(loadParties(host.storage), result.saveTo, (m) =>
          setMemberJob(m, job.job.name, result.stats, "manual")
        );
        saveParties(host.storage, parties);
      }
    });
}
