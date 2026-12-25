import { Injectable } from "@angular/core";
import { Subject, Observable } from "rxjs";
import { filter, map } from "rxjs/operators";
import { AbilityMap, AbilityUsageMap } from "../core/Maps";
import { IBoss, IJobStats } from "../core/Models";
import { AttackHit } from "../core/HitPattern";
import { AttackSequence, Stampable } from "../core/AttackSequences";

type EventName<T> = Extract<keyof T, string>;

type DispatcherEvent<T, U extends EventName<T> = EventName<T>> = {
  name: U;
  payload: T[U];
};

/** The boss a template is saved for, as the boss templates dialog knows it. */
export type BossTemplateTarget = {
  /** The template's name to save over, or the name of the boss for a new one. */
  name: string;
  /** The FFLogs encounter. */
  reference: number;
  isPrivate: boolean;
  zone?: string;
  /** The names of the user's templates of the boss, to tell a new one apart. */
  existing?: string[];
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
  /** Opens the plan as this table (a TableTemplate) in a new tab. */
  openTable: string;
  /** Opens the cheat sheet of the job with this id in a new tab. */
  openCheatSheet: string;
  similarClick: string;
  similarAllClick: string[];
  abilityClick: string;
  availAbilityClick: {
    abilityMap: AbilityMap;
    attackId: string;
    /** The player to use it on, for an ability used on another player. */
    target?: string;
  };
  bossTemplateSave: DialogClose & BossTemplateTarget;
  bossTemplateSaveAsNew: DialogClose & BossTemplateTarget;
  bossTemplatesLoad: DialogClose & {
    boss: IBoss;
    encounter: number;
    /** The template was not loaded: the dialog stays open and can load again. */
    failed?: () => void;
  };
  removeJob: string;
  /** Opens the dialog that gives the player of this job another one. */
  changeJob: string;
  toggleAttackPin: string;
  /** Who the attack hits. */
  setAttackHit: {
    attackId: string;
    hit: AttackHit;
  };
  /** The player is (not) healed before the attack: it hits from what the previous hit left. */
  setNotHealed: {
    attackId: string;
    jobId: string;
    notHealed: boolean;
  };
  attackCopy: string[];
  attackEdit: string;
  /** Opens the attack dialog on these copies of one attack, to change them together. */
  attacksEditAll: string[];
  /** The attack or the sequence to arm for the Stamp tool, from the attack palette; null lets go of the armed one. */
  paletteArm: Stampable | null;
  /** Opens the dialog that repeats these boss attacks later in the fight. */
  attacksRepeat: string[];
  /** Opens the dialog that keeps these boss attacks as a sequence of the plan. */
  sequenceSave: string[];
  /** Opens the plan's sequence of the id, to change it. */
  sequenceEdit: string;
  /** Removes the plan's sequence of the id. */
  sequenceRemove: string;
  /** Keeps a copy of a catalog's sequence in the plan. */
  sequenceKeep: AttackSequence;
  /** The boss attacks to mark on the timeline: the copies of the attack pointed at in the palette. None unmarks. */
  paletteMark: string[];
  /** Opens the catalogs of boss attacks. */
  attackCatalogsOpen: void;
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
  /** "Checkpoint when this phase ends" of a phase was switched. */
  downtimeCheckpoint: {
    id: string;
    checkpoint: boolean;
  };
  downtimeRemove: string;
  /** The text to put in place of the plan's notes; an empty one removes them. */
  planNote: string;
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
