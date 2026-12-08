import { Injectable } from "@angular/core";
import { Subject, Observable } from "rxjs";
import { filter, map } from "rxjs/operators";
import { AbilityMap, AbilityUsageMap } from "../core/Maps";
import { IBoss, IJobStats } from "../core/Models";

type EventName<T> = Extract<keyof T, string>;

type DispatcherEvent<T, U extends EventName<T> = EventName<T>> = {
  name: U;
  payload: T[U];
};

export type DialogClose = {
  close: () => void;
};

export type DispatcherPayloads = {
  updateSettings: void;
  changeJobStats: {
    id: string;
    data: IJobStats;
  };
  /** Opens the dialog for the stats of the job with this id. */
  editJobStats: string;
  similarClick: string;
  similarAllClick: string[];
  abilityClick: string;
  availAbilityClick: {
    abilityMap: AbilityMap;
    attackId: string;
  };
  bossTemplateSave: DialogClose & {
    name: string;
    reference: number;
    isPrivate: boolean;
  };
  bossTemplateSaveAsNew: DialogClose & {
    name: string;
    reference: number;
    isPrivate: boolean;
  };
  bossTemplatesLoad: DialogClose & {
    boss: IBoss;
    encounter: number;
    /** The template was not loaded: the dialog stays open and can load again. */
    failed?: () => void;
  };
  removeJob: string;
  toggleAttackPin: string;
  attackCopy: string[];
  attackEdit: string;
  attacksSetColor:{
    ids: string[],
    color: string
  }
  updateFilter: void;
  updateView: void;
  abilitySaveSettings: {
    id: string;
    settings: any;
  };
  hideJobAbility: string;
  clearJobAbility: string;
  fillJobAbility: string;
  fillJob: string;
  jobAbilityRestoreAll: string;
  jobAbilityRestore: string;
  toggleJobCompactView: string;
  toggleJobAbilityCompactView: string;
  downTimeColor: {
    id: string;
    color: string;
  };
  downtimeComment: {
    id: string;
    comment: string;
  };
  abilitiesRemove: string[];
  attacksRemove: string[];
  downtimeRemove: string;
  selectDowntimes: string;
};

@Injectable()
export class DispatcherService<T> {
  constructor() {}

  private events = new Subject<DispatcherEvent<T>>();

  on<U extends EventName<T>>(name: U): Observable<T[U]> {
    return this.events.pipe(
      filter((event): event is DispatcherEvent<T, U> => event.name === name),
      map((event) => event.payload)
    );
  }

  dispatch<U extends EventName<T>>(
    name: U,
    payload?: T[U]
  ) {
    this.events.next({ name, payload } as DispatcherEvent<T, U>);
  }

  destroy() {
    this.events.complete();
    this.events = new Subject<DispatcherEvent<T>>();
  }
}
