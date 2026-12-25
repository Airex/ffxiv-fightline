import * as Models from "./Models";
import * as _ from "lodash";
import { FFLogsImportBossAttacksSource, ISettings } from "../services/SettingsService";
import { IPresetTemplate, JobPresets } from "./Models";
import { Holders } from "./Holders";
import { Utils } from "./Utils";
export class PresenterManager implements Models.IPresenterData {

  tags: string[] = Models.DefaultTags;
  sources: string[] = [];
  filter: Models.IFilter = Models.defaultFilter();
  view: Models.IView = Models.defaultView();
  fightLevel = 100;
  private jobFilters: JobPresets = {};
  language: Models.SupportedLanguages = Models.SupportedLanguages[localStorage.getItem("lang") || "en"];
  selectedPreset: string = undefined;
  presets: Record<string, IPresetTemplate> = {};
  fflogsSource = false;
  /** Set by the plan's controller: the checkpoints of the plan as it is now. */
  checkpoints?: () => readonly number[];
  /**
   * View options set for this tab only (opening a pull comparison turns its marks on), each
   * with the value kept in its place when the view is saved.
   */
  private tabOnly: Partial<Models.IView> = {};

  constructor(private storage: Models.IStorage) {

  }

  public get activeTags(): { text: string, checked: boolean }[] {
    return this.tags.concat("Other").map(t => ({
      text: t,
      checked: this.filter?.attacks?.tags?.includes(t) || false
    }));
  }

  public get activeSources(): { text: string, checked: boolean }[] {
    return this.sources.concat("Other").map(t => ({
      text: t,
      checked: this.filter?.attacks?.sources?.includes(t) || false
    }));
  }

  setLang(lang: string) {
    this.language = Models.SupportedLanguages[lang];
    localStorage.setItem("lang", lang);
  }

  /**
   * Makes the plan look as the preset says. The preset is copied: what is changed on the page
   * afterwards does not change the preset, until it is saved again.
   */
  loadTemplate(template: Models.IPresetTemplate, holders: Holders) {
    const copy = Utils.clone(template);
    if (copy.filter) {
      this.filter = copy.filter;
    }
    // a preset saved by an older version has no value for the view options added since
    this.view = { ...Models.defaultView(), ...copy.view };
    const jobFilters = copy.jobFilters || {};
    this.jobFilters = holders.jobs.getAll().reduce((acc, j) => {
      acc[j.id] = jobFilters[j.job.name] || {};
      return acc;
    }, {});
  }

  reset() {
    this.tags = Models.DefaultTags;
    this.fightLevel = 100;
    this.sources = [];
    this.filter = Models.defaultFilter();
    this.view = Models.defaultView();
    this.jobFilters = {};
    // the presenter is shared by every plan opened on the page: a preset chosen in one
    // plan is not the preset of the next
    this.selectedPreset = undefined;
  }

  jobFilter(jobId: string): Models.JobPreset {
    this.jobFilters[jobId] ||= {
      abilityCompact: [],
      abilityHidden: [],
      filter: {}
    };
    return this.jobFilters[jobId];
  }

  addTags(t: string[]) {
    if (t) {
      const newtags = _.without(t, ...this.tags);
      this.tags = _.union(this.tags, t);
      this.filter.attacks.tags = _.union(this.filter.attacks.tags, newtags);
    }
  }

  addSource(s: string) {
    if (s) {
      const newsources = _.without([s], ...this.sources);
      this.sources = _.union(this.sources, [s]);
      this.filter.attacks.sources = _.union(this.filter.attacks.sources, newsources);
    }
  }

  setJobCompact(jobId: string, value: boolean) {
    this.jobFilter(jobId).isCompact = value;
  }

  setJobCollapsed(jobId: string, value: boolean) {
    this.jobFilter(jobId).isCollapsed = value;
  }

  setHiddenAbility(jobId: string, ability: string, value: boolean) {
    const hidden = this.jobFilter(jobId).abilityHidden;

    const index = hidden.indexOf(ability);
    if (value && index === -1) {
      hidden.push(ability);
    }
    if (!value && index >= 0) {
      hidden.splice(index, 1);
    }
  }

  setAbilityCompact(jobId: string, ability: string, value: boolean) {
    const f = this.jobFilter(jobId);
    f.abilityCompact ||= [];

    const compact = f.abilityCompact;

    const index = compact.indexOf(ability);
    if (value && index === -1) {
      compact.push(ability);
    }
    if (!value && index >= 0) {
      compact.splice(index, 1);
    }
  }

  setFightLevel(level: number) {
    this.fightLevel = level;
  }

  setFflogsSource(arg0: "cast" | "damage") {
    if (this.filter.attacks) {
      this.filter.attacks.fflogsSource = arg0;
    }
  }


  /** Sets a view option for this tab only: saving the view keeps the value it had before. */
  setViewForTab<K extends keyof Models.IView>(key: K, value: Models.IView[K]): void {
    if (!(key in this.tabOnly)) {
      (this.tabOnly as Record<K, Models.IView[K]>)[key] = this.view[key];
    }
    this.view[key] = value;
  }

  /** Gives a view option set for this tab only its value back. */
  endViewForTab(key: keyof Models.IView): void {
    if (key in this.tabOnly) {
      (this.view as unknown as Record<string, unknown>)[key] = this.tabOnly[key];
      delete this.tabOnly[key];
    }
  }

  /** The view as it is saved: options set for this tab only keep the value they had. */
  private get keptView(): Models.IView {
    return { ...this.view, ...this.tabOnly };
  }

  setSettings(iSettings: ISettings) {
    if (iSettings.main.defaultFilter) {
      this.filter = iSettings.main.defaultFilter;
    }
    if (iSettings.main.defaultView) {
      this.view = iSettings.main.defaultView;
      this.tabOnly = {};
    }

    if (this.filter && this.filter.attacks) {
      this.filter.attacks.fflogsSource =
        iSettings.fflogsImport.bossAttacksSource === FFLogsImportBossAttacksSource.Cast ? "cast" : "damage";
    }
  }

  save(id: string) {
    this.storage.setObject("presenter_" + id, {
      filter: this.filter,
      view: this.keptView,
      jobFilters: this.jobFilters,
      // read back by load(), like the filter and the view
      fightLevel: this.fightLevel,
      name: this.selectedPreset
    });
  }

  load(id: string): boolean {
    this.selectedPreset = undefined;
    const data = this.storage.getObject<any>("presenter_" + id);
    if (data) {
      if (data.filter) {
        this.filter = data.filter;
      }
      if (data.view) {
        // a view kept by an older version has no value for the options added since
        this.view = { ...Models.defaultView(), ...data.view };
        this.tabOnly = {};
      }
      if (data.jobFilters) {
        this.jobFilters = data.jobFilters;
      }
      if (data.fightLevel) {
        this.fightLevel = data.fightLevel;
      }
      // older versions kept the id of the plan here when no preset was chosen
      if (data.name && data.name !== id) {
        this.selectedPreset = data.name;
      }
    }
    return !!data;
  }

  addPreset(id: string, preset: Models.IPresetTemplate) {
    const presetName = id?.trim();
    if (presetName) {
      this.presets[presetName] = preset;
    }
  }

  generatePresetTemplate(holders: Holders): IPresetTemplate {
    const template: IPresetTemplate = Utils.clone({
      filter: this.filter,
      view: this.keptView,
      jobFilters: Object.entries(this.jobFilters).reduce((acc, [id, filter]) => {
        const jobMap = holders.jobs.get(id);
        if (jobMap) {
          acc[jobMap.job.name] = filter;
        }
        return acc;
      }, {})
    });
    return template;
  }
}



