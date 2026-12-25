import { marker } from "@biesbjerg/ngx-translate-extract-marker";
import { firstValueFrom } from "rxjs";
import { FightTimeLineController } from "../../core/FightTimeLineController";
import { GALLERY_PATH, PublishSource } from "../../core/Gallery";
import { accessOfFight } from "../../core/PlanAccess";
import type { IFightSerializeData } from "../../core/SerializeController";
import { confirmUnpublish, PublishApi } from "../../dialogs/publishDialog/publish.model";
import type { DialogService } from "../../services/DialogService";
import type { IFightService } from "../../services/fight/fight.service-interface";
import { copyText } from "./planAccess";
import { bossRefOf, planLink } from "./planCommands";

/** What Publish needs of the page: the timeline or a table. */
export interface PublishHost {
  controller(): FightTimeLineController | undefined;
  fightId(): string;
  fightService: IFightService;
  dialogService: Pick<DialogService, "openPublish" | "confirm">;
  /** The user signed in, or nobody. */
  username(): string | null | undefined;
}

/**
 * Before a plan made from a report that is not public on FFLogs is published or updated: the user
 * agrees each time, as for a boss template, since everyone can open a published plan.
 */
export function confirmPrivatePublish(fromPrivateReport: boolean, dialogs: Pick<DialogService, "confirm">): Promise<boolean> {
  if (!fromPrivateReport) {
    return Promise.resolve(true);
  }
  return dialogs.confirm(
    marker("fightline.privateReport.publishTitle"),
    marker("fightline.privateReport.publishText"),
    marker("fightline.privateReport.publishOk")
  );
}

/** The plan as it is now, with every change made here: what is published does not wait for a save. */
function sourceOf(controller: FightTimeLineController, fight: string): PublishSource {
  return {
    fight,
    data: JSON.parse(controller.createSerializer().serializeFight().data) as IFightSerializeData,
    summary: controller.summary(),
  };
}

function publishApi(fightService: IFightService, fightId: string): PublishApi {
  return {
    source: () => firstValueFrom(fightService.getPublishedFrom(fightId)),
    copy: async (id) => JSON.parse((await firstValueFrom(fightService.getFight(id))).data) as IFightSerializeData,
    publish: (request) => firstValueFrom(fightService.publishPlan(request)),
    unpublish: (id) => firstValueFrom(fightService.unpublishPlan(id)),
  };
}

/** Menu → Publish. */
export async function openPublish(host: PublishHost): Promise<void> {
  const controller = host.controller();
  if (!controller) {
    return;
  }
  const fight = controller.data.fight;
  const fightId = host.fightId();
  await host.dialogService.openPublish({
    planName: fight?.name || "",
    user: host.username() || null,
    // a draft is no plan of an account yet
    api: fightId && accessOfFight(fight).saved ? publishApi(host.fightService, fightId) : null,
    reference: bossRefOf(controller.data.boss),
    plan: () => sourceOf(controller, fightId),
    mayPublish: () => confirmPrivatePublish(controller.fromPrivateReport, host.dialogService),
    confirmUnpublish: () => confirmUnpublish(host.dialogService),
    link: (id) => planLink(location.origin, id),
    copyText: (text) => copyText(text, navigator.clipboard),
  });
}

/** Menu → Published plans: in a tab of its own, beside the plan. */
export function openGallery(open: typeof window.open = window.open.bind(window)): void {
  open(GALLERY_PATH, "_blank");
}
