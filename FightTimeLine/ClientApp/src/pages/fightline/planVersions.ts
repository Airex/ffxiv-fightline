import { marker } from "@biesbjerg/ngx-translate-extract-marker";
import { TranslateService } from "@ngx-translate/core";
import { firstValueFrom } from "rxjs";
import { FightTimeLineController } from "../../core/FightTimeLineController";
import {
  beforeRestoreName,
  CURRENT_VERSION,
  IPlanVersion,
  versionDiffParams,
  versionPlan,
  versionProblemOf,
  versionsOwner,
} from "../../core/PlanVersions";
import { diffPlans } from "../../core/PlanVersionDiff";
import { PresenterManager } from "../../core/PresentationManager";
import { IFightSerializeData } from "../../core/SerializeController";
import { VersionsApi, VersionsDialogResult } from "../../dialogs/versionsDialog/versions.model";
import { DialogService, IFightService, ScreenNotificationsService } from "../../services";

/** What the named versions of the plan need of the page: the timeline or a table. */
export interface VersionPanelHost {
  controller(): FightTimeLineController | undefined;
  presenter: PresenterManager;
  fightService: IFightService;
  dialogService: DialogService;
  notification: ScreenNotificationsService;
  translate: TranslateService;
  /** The user signed in, or nobody. */
  username(): string | null | undefined;
  fightId(): string;
  /** The page draws the marks of a comparison on the timeline; a table opens the list instead. */
  drawsMarks: boolean;
  /** Opens the Version differences table in a tab of its own. */
  openTable(fightId: string, params: { a: string; b: string }): void;
  /** Ends the pull comparison and the report statistics: their bar is where the version's is. */
  closeOtherComparisons(): void;
  /** The plan was restored: the page draws it again, switched to the version's level when it has another. */
  restored(level: number | undefined): void;
}

/**
 * The named versions of a saved plan (Plan menu → Versions): the dialog, then what it closed
 * with. A version compared with the plan as it is shows in a bar under the timeline with marks on
 * it (View → Version differences), as a pull comparison does; two versions are compared in a
 * table. Restoring a version puts it in place of the plan as one step to undo, after the plan as
 * it was is kept as a version of its own. The comparison is not saved and not shared: Close or
 * a reload drops it.
 */
export class VersionPanel {
  constructor(private readonly host: VersionPanelHost) {}

  /** Plan menu → Versions. */
  async open(): Promise<void> {
    const { host } = this;
    const controller = host.controller();
    if (!controller) {
      return;
    }
    const fight = controller.data.fight;
    const fightId = host.fightId() && fight?.id ? host.fightId() : "";
    const result = await host.dialogService.openVersions({
      planName: fight?.name || "",
      owner: versionsOwner(fight, host.username()),
      api: this.api(fightId),
      confirmRemove: (name) =>
        host.dialogService.confirm(
          marker("versions.delete.title"),
          marker("versions.delete.content"),
          marker("versions.delete.ok"),
          { name }
        ),
    });
    await this.act(fightId, result);
  }

  /** Compares the plan as it is with the version: the bar and the marks, or on a table the list. */
  async compare(version: IPlanVersion): Promise<void> {
    const { host } = this;
    const fightId = host.fightId();
    if (!fightId) {
      return;
    }
    if (!host.drawsMarks) {
      host.openTable(fightId, versionDiffParams(version.id, CURRENT_VERSION));
      return;
    }
    const data = await this.versionData(fightId, version);
    const controller = host.controller();
    if (!data || !controller) {
      return;
    }
    host.closeOtherComparisons();
    host.presenter.setViewForTab("versionDiff", true);
    controller.overlays.setVersionComparison({
      version,
      data,
      current: () => this.current(controller),
      translate: (key, params) => host.translate.instant(key, params),
    });
  }

  /** The bar's Close: the marks go, the view the plan keeps is not changed. */
  close(): void {
    this.host.controller()?.overlays.setVersionComparison(undefined);
    this.host.presenter.endViewForTab("versionDiff");
  }

  /** The bar's list: the comparison as a table in a tab of its own, which reads both sides again. */
  openTable(): void {
    const compared = this.host.controller()?.overlays.comparedVersion;
    const fightId = this.host.fightId();
    if (compared && fightId) {
      this.host.openTable(fightId, versionDiffParams(compared.version.id, CURRENT_VERSION));
    }
  }

  /**
   * Puts the version in place of the plan, once the user said so: first the plan as it is is kept
   * as a version of its own, and without it nothing is restored. One step to undo, and everyone
   * who follows the plan gets it.
   */
  async restore(version: IPlanVersion): Promise<void> {
    const { host } = this;
    const fightId = host.fightId();
    const controller = host.controller();
    if (!fightId || !controller) {
      return;
    }
    const ok = await host.dialogService.confirm(
      marker("versions.restore.title"),
      marker("versions.restore.content"),
      marker("versions.restore.ok"),
      { name: version.name }
    );
    if (!ok) {
      return;
    }
    const data = await this.versionData(fightId, version);
    if (!data) {
      return;
    }
    // the level is each viewer's: a version that differs only by it is the plan as it is
    if (!diffPlans(data, this.current(controller)).changes.some((c) => !(c.subject === "setting" && c.id === "level"))) {
      host.notification.info(host.translate.instant(marker("versions.restore.same"), { name: version.name }), 4000);
      return;
    }
    try {
      const name = beforeRestoreName(host.translate.instant(marker("versions.beforeRestore"), { name: version.name }));
      await firstValueFrom(host.fightService.createVersion(fightId, name, this.currentJson(controller), true));
    } catch (error) {
      console.error(error);
      host.notification.error(
        host.translate.instant(
          versionProblemOf(error) === "notSaved" ? marker("versions.dialog.notSaved") : marker("versions.restore.notKept")
        )
      );
      return;
    }
    const result = controller.restorer.restore(data);
    // compared with the version restored, the plan has no differences left to show
    if (controller.overlays.comparedVersion?.version.id === version.id) {
      this.close();
    }
    host.restored(result.level);
    host.notification.success(host.translate.instant(marker("versions.restore.done"), { name: version.name }));
  }

  private async act(fightId: string, result: VersionsDialogResult | undefined): Promise<void> {
    if (!result || !fightId) {
      return;
    }
    switch (result.action) {
      case "compare":
        return this.compare(result.version);
      case "compareTwo":
        return this.host.openTable(fightId, versionDiffParams(result.a.id, result.b.id));
      case "restore":
        return this.restore(result.version);
    }
  }

  /** The server's calls for the versions of this plan; a plan never saved has none. */
  private api(fightId: string): VersionsApi {
    const { fightService } = this.host;
    return {
      list: () => (fightId ? firstValueFrom(fightService.getVersions(fightId)) : Promise.resolve([])),
      create: (name) => {
        const controller = this.host.controller();
        return firstValueFrom(fightService.createVersion(fightId, name, controller ? this.currentJson(controller) : "", false));
      },
      rename: (id, name) => firstValueFrom(fightService.renameVersion(fightId, id, name)),
      remove: (id) => firstValueFrom(fightService.removeVersion(fightId, id)),
    };
  }

  /** The plan the version keeps, or undefined after saying why there is none. */
  private async versionData(fightId: string, version: IPlanVersion): Promise<IFightSerializeData | undefined> {
    try {
      const loaded = await firstValueFrom(this.host.fightService.getVersion(fightId, version.id));
      const data = versionPlan(loaded?.data);
      if (data) {
        return data;
      }
    } catch (error) {
      console.error(error);
    }
    this.host.notification.error(this.host.translate.instant(marker("versions.notRead"), { name: version.name }));
    return undefined;
  }

  /** The plan as it is now, as Save writes it. */
  private currentJson(controller: FightTimeLineController): string {
    return controller.createSerializer().serializeFight(undefined).data;
  }

  private current(controller: FightTimeLineController): IFightSerializeData {
    return JSON.parse(this.currentJson(controller));
  }
}
