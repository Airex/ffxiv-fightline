import { ChangeDetectionStrategy, Component, Inject, Input } from "@angular/core";
import { TranslatePipe } from "@ngx-translate/core";
import { IStandIn, SupportedLanguages } from "../../core/Models";
import { IGameService } from "../../services/game.service-interface";
import { gameServiceToken } from "../../services/game.service-provider";
import { AreaComponent } from "../area/area.component";

/** An ability of a job, in the language of the site. */
interface JobAbility {
  job: string;
  jobIcon?: string;
  ability: string;
}

/**
 * What a stand-in of a role slot is, in the ability's side panel: each job's ability it stands for,
 * and the one of them it is counted as.
 */
@Component({
  selector: "stand-in",
  templateUrl: "./standIn.component.html",
  styleUrls: ["./standIn.component.css"],
  changeDetection: ChangeDetectionStrategy.Eager,
  imports: [AreaComponent, TranslatePipe],
})
export class StandInComponent {
  /** The stand-in's; nothing is shown for an ability that is none. */
  @Input() standIn: IStandIn | undefined;
  /** The fight level, which the abilities are those of. */
  @Input() level = 100;
  @Input() language: SupportedLanguages | undefined;

  constructor(@Inject(gameServiceToken) private gameService: IGameService) {}

  get abilities(): JobAbility[] {
    return (this.standIn?.for || []).map((f) => this.named(f));
  }

  get countedAs(): JobAbility | undefined {
    return this.standIn?.countedAs ? this.named(this.standIn.countedAs) : undefined;
  }

  private named({ job: jobName, ability: abilityName }: { job: string; ability: string }): JobAbility {
    const job = this.gameService.jobRegistry.getJob(jobName);
    const ability = job?.abilities[abilityName];
    return {
      job: (this.language && job?.translation?.[this.language]) || jobName,
      jobIcon: job?.icon,
      ability: (this.language && ability?.translation?.[this.language]) || abilityName,
    };
  }
}
