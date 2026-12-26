import { ChangeDetectionStrategy, Component, Inject, OnInit } from "@angular/core";
import { RouterLink } from "@angular/router";
import { TranslatePipe, TranslateService } from "@ngx-translate/core";
import { NzIconDirective } from "ng-zorro-antd/icon";
import { NzTooltipDirective } from "ng-zorro-antd/tooltip";
import { PointerLightDirective } from "../../../helpers/pointerLight.directive";
import { RotationMarkComponent } from "../../../components/rotationMark/rotationMark.component";
import { ROTATION_JOB_NAMES } from "../../../core/Rotation/jobNames";
import { loadLibrary, SavedRotation } from "../../../core/Rotation/library";
import { IGameService } from "../../../services/game.service-interface";
import { gameServiceToken } from "../../../services/game.service-provider";
import { LocalStorageService } from "../../../services/LocalStorageService";
import { relativeTime } from "../home.utils";
import { PanelGroup, panelGroups, recentRotations } from "./rotationPanel.model";

/**
 * The rotation planner's band on the home page: a tool of its own, apart from plans. It opens the
 * planner, starts a new rotation for a job, or opens one of the last rotations of this browser.
 * It loads only the list of rotations and the names of the jobs, not the planner.
 */
@Component({
  selector: "rotation-panel",
  templateUrl: "./rotationPanel.component.html",
  styleUrls: ["./rotationPanel.component.css"],
  changeDetection: ChangeDetectionStrategy.Eager,
  imports: [RotationMarkComponent, RouterLink, TranslatePipe, NzIconDirective, NzTooltipDirective, PointerLightDirective],
})
export class RotationPanelComponent implements OnInit {

  recent: SavedRotation[] = [];

  private now = new Date();
  /** The groups of jobs for each language they were made in: not made again on every check. */
  private readonly groupsByLang = new Map<string, PanelGroup[]>();

  constructor(
    @Inject(gameServiceToken) private gameService: IGameService,
    private translate: TranslateService,
    private storage: LocalStorageService,
  ) { }

  ngOnInit(): void {
    this.now = new Date();
    this.recent = recentRotations(loadLibrary(this.storage), ROTATION_JOB_NAMES);
  }

  /** The jobs to start a rotation for, by role, named in the page's language. */
  groups(): PanelGroup[] {
    const lang = this.translate.getCurrentLang();
    let groups = this.groupsByLang.get(lang);
    if (!groups) {
      groups = panelGroups(ROTATION_JOB_NAMES, this.gameService.jobRegistry.getJobs(), lang);
      this.groupsByLang.set(lang, groups);
    }
    return groups;
  }

  /** A rotation's name; one that has none is called as the planner calls it. */
  nameOf(item: SavedRotation): string {
    return item.name || this.translate.instant("rotation.untitled");
  }

  /** When a rotation was saved, in words; nothing when that is not known. */
  ago(item: SavedRotation): string {
    return item.modified ? relativeTime(new Date(item.modified), this.now, this.translate.getCurrentLang()) : "";
  }

  iconOf(item: SavedRotation): string {
    return this.gameService.jobRegistry.getJob(item.job)?.icon || "";
  }

  /** The whole name, which the band may cut, and when the rotation was saved. */
  hintOf(item: SavedRotation): string {
    return [this.nameOf(item), this.ago(item)].filter(Boolean).join(" · ");
  }
}
