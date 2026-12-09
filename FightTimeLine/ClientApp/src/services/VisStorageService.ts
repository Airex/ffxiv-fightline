import { Injectable } from "@angular/core";
import {DataSetDataGroup, DataSetDataItem } from "vis-timeline";
import { Holders } from "../core/Holders";
import { ITimelineContainer } from "../core/Holders/BaseHolder";
import { PresenterManager } from "../core/PresentationManager";
import { LocalStorageService } from "./LocalStorageService";
import { LanguageService } from "./LanguageService";
import { DataGroup, DataItem } from "ngx-vis";
import { DataSet } from "vis-data";

@Injectable({ providedIn: "root" })
export class VisStorageService {
  private items: DataSetDataItem;
  private groups: DataSetDataGroup;
  private itemsBoss: DataSetDataItem;
  private groupsBoss: DataSetDataGroup;

  public holders: Holders;
  public presenter: PresenterManager;

  constructor(
    private storage: LocalStorageService,
    language?: LanguageService
  ) {
    this.items = new DataSet<DataItem>([], {});
    this.groups = new DataSet<DataGroup>([], {});
    this.itemsBoss = new DataSet<DataItem>([], {});
    this.groupsBoss = new DataSet<DataGroup>([], {});

    this.bossContainer.groups.add({ id: "boss", content: "BOSS", className: "boss" });
    this.playerContainer.groups.add({ id: 0, content: "", className: "" });

    this.presenter = new PresenterManager(this.storage);
    this.holders = new Holders(this.playerContainer, this.bossContainer);

    // lives as long as the app: no need to unsubscribe
    language?.changed.subscribe((lang) => this.setLang(lang));
  }

  /** Shows the game texts of the plan in the language. */
  setLang(lang: string) {
    this.presenter.setLang(lang);
    {
      const all = this.holders.abilities.getAll();
      all.forEach(a => a.applyData({}));
      this.holders.abilities.update(all);
    }
    {
      const all = this.holders.jobs.getAll();
      all.forEach(a => a.applyData({}));
      this.holders.jobs.update(all);
    }
  }

  get playerContainer(): ITimelineContainer {
    return {
      items: this.items,
      groups: this.groups
    };
  }

  get bossContainer(): ITimelineContainer {
    return {
      items: this.itemsBoss,
      groups: this.groupsBoss
    };
  }

  clear() {
    this.holders.clear();
  }
}
