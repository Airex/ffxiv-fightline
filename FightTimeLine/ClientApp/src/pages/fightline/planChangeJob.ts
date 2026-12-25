import { FightTimeLineController } from "../../core/FightTimeLineController";
import { Holders } from "../../core/Holders";
import { loadParties, partyStatsOf, PartyStore } from "../../core/Parties";
import { PresenterManager } from "../../core/PresentationManager";
import { changeJobData } from "../../dialogs/changeJobDialog/changeJob.model";
import type { DialogService } from "../../services/DialogService";
import type { IJobRegistryService } from "../../services/jobregistry.service-interface";
import type { ScreenNotificationsService } from "../../services/ScreenNotificationsService";

/** What Change job needs of the page that shows the plan: the timeline or a table. */
export interface ChangeJobHost {
  controller: FightTimeLineController;
  holders: Holders;
  presenter: PresenterManager;
  registry: IJobRegistryService;
  storage: PartyStore;
  dialogService: Pick<DialogService, "openChangeJob">;
  notification: Pick<ScreenNotificationsService, "showJobChanged">;
}

/**
 * Change job in a job's side panel: the dialog, then the change as one step to undo and a line that
 * says what became of the uses. True when the job was changed: the page shows the job again.
 */
export async function changeJob(host: ChangeJobHost, id: string): Promise<boolean> {
  const { controller, holders, presenter, registry } = host;
  const parties = loadParties(host.storage);
  const data = changeJobData(
    { controller, holders, registry, level: presenter.fightLevel, language: presenter.language, parties },
    id
  );
  const chosen = data && (await host.dialogService.openChangeJob(data));
  // others can change the plan while the dialog is open: the player may be gone by now
  const before = holders.jobs.get(id);
  if (!chosen || !before) {
    return false;
  }
  const from = before.fullName;
  const uses = controller.party.changeJob(
    id,
    chosen.job,
    chosen.counterparts,
    partyStatsOf(parties, before.actorName, chosen.job)?.stats
  );
  if (!uses) {
    return false;
  }
  host.notification.showJobChanged(from, holders.jobs.get(id).fullName, uses);
  return true;
}
