import { DataGroup } from "vis-timeline";
import { BaseEventFields } from "../FFLogs";
import { IForSidePanel } from "../Holders/BaseHolder";
import { IAbilityFilter, IJob, IJobStats, IPresenterData } from "../Models";
import { BaseMap } from "./BaseMap";

export interface IJobMapData {
  actorName?: string;
  stats?: IJobStats;
}

export class JobMap extends BaseMap<string, DataGroup, IJobMapData> implements IForSidePanel {

  constructor(presenter: IPresenterData, id: string, public job: IJob, data: IJobMapData, public pet?: string) {
    super(presenter, id);
    this.pet = pet || job.defaultPet;
    this.applyData(data);
  }

  get isCompact(): boolean {
    return this.presenter.jobFilter(this.id).isCompact;
  }


  get filter(): IAbilityFilter {
    const jf = this.presenter.jobFilter(this.id);
    jf.filter ||= {};
    return jf.filter;
  }

  get actorName(): string {
    return this.data.actorName || "";
  }

  /** Another player's name, or none. applyData merges, so it could not take the name away. */
  setActorName(name: string | undefined): void {
    this.data.actorName = name || undefined;
    this.applyData();
  }

  get stats(): IJobStats {
    this.data.stats ||= {};
    return this.data.stats;
  }

  /**
   * Puts these stats in place of the job's. applyData merges, so it could not take a stat
   * away: a stat emptied in the dialog came back, and undo kept the stats a change had added.
   */
  replaceStats(stats: IJobStats): void {
    this.data.stats = { ...stats };
    this.applyData();
  }

  get collapsed(): boolean {
    return this.presenter.jobFilter(this.id).isCollapsed || false;
  }

  get showNested() { return this.item.showNested; }

  get order(): number {
    return (this.item as any).value;
  }

  static jobIndex = 0;
  sidePanelComponentName = "job";
  public index: number | undefined = JobMap.jobIndex += 100;
  // settings: ISettingData[];


  onDataUpdate(data: IJobMapData): void {
    this.setItem(this.createJob(this.job, this.id, data));
  }

  getDisplayName(): string {
    return this.job.name + " " + this.data.actorName;
  }

  createElementFromHtml(htmlString): HTMLElement {
    const div = document.createElement('div');
    div.innerHTML = htmlString.trim();

    // Change this to div.childNodes to support multiple top-level nodes
    return div;
  }

  // getSettingData(name: string): ISettingData {
  //   return this.settings && this.settings.find && this.settings.find(it => it.name === name);
  // }

  // getSetting(name: string): IAbilitySetting {
  //   return this.job.settings?.find(it => it.name === name);
  // }

  public get translated() {
    // a translation can be missing or empty for a language
    return this.job.translation?.[this.presenter.language] || this.job.name;
  }

  /** The job's full name in the plan's language, as the Add Job panel shows it. */
  public get fullName(): string {
    const language = this.presenter.language;
    return (language && this.job.fullNameTranslation?.[language]) || this.job.fullName || this.translated;
  }

  createJob(job: IJob, id: string, data: IJobMapData): DataGroup {

    const name = this.translated;
    const el = this.createElementFromHtml(
      `<span class="expand-sign${this.collapsed ? " collapsed" : ""}"></span><img class='abilityIcon' src='${job.icon}'/><span class='jobName'>${name}</span>`);

    return {
      id,
      content: el,
      className: this.buildClass({ job: true }),
      value: this.index,
      title: data.actorName,
    } as DataGroup;
  }

  detectAbility(event: BaseEventFields): { offset: number; name: string } {
    const data = Object.values(this.job.abilities).map(a => a.detectStrategy.process(event)).filter(Boolean);
    if (data.length > 1) {
      throw Error("More then 1 ability");
    }
    return data[0];
  }
}
