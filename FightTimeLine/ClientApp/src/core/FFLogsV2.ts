import {
  AbilityType,
  Actor,
  ActorFightInstance,
  ActorType,
  BaseEventFields,
  Fight,
  Pet,
  Phase,
  ProcessedReportFightsResponse,
  ReportLanguage,
} from "./FFLogs";

/*
 * FFLogs' v2 API, as the site's server (/api/fflogs) passes it on, and its translation into the
 * v1 shapes the rest of the app reads (Parser, collectors, the import dialog). Only this file
 * knows v2: the fights, actors and abilities of a report come once, and events refer to them by id.
 */

export interface V2FightActor {
  id: number;
  gameID: number;
  petOwner?: number | null;
  instanceCount?: number | null;
  groupCount?: number | null;
}

export interface V2Fight {
  id: number;
  encounterID: number;
  name: string;
  difficulty?: number | null;
  size?: number | null;
  kill?: boolean | null;
  inProgress?: boolean | null;
  standardComposition?: boolean | null;
  startTime: number;
  endTime: number;
  /** Percent, 0 to 100. */
  bossPercentage?: number | null;
  /** Percent, 0 to 100. */
  fightPercentage?: number | null;
  lastPhase?: number | null;
  lastPhaseAsAbsoluteIndex?: number | null;
  lastPhaseIsIntermission?: boolean | null;
  friendlyPlayers?: number[] | null;
  friendlyPets?: V2FightActor[] | null;
  enemyNPCs?: V2FightActor[] | null;
  enemyPets?: V2FightActor[] | null;
  phaseTransitions?: { id: number; startTime: number }[] | null;
}

export interface V2Actor {
  id: number;
  gameID: number;
  name: string;
  /** "Player", "Pet" or "NPC". */
  type: string;
  /** A player's job ("WhiteMage"), or "Boss" / "NPC". */
  subType: string;
  server?: string | null;
  petOwner?: number | null;
  icon?: string | null;
}

export interface V2Ability {
  gameID: number;
  name: string;
  icon: string;
  /** The damage type, as a number in a string ("1024"). */
  type: string;
}

export interface V2Report {
  code: string;
  title: string;
  startTime: number;
  endTime: number;
  visibility?: string;
  zone?: { id: number; name: string } | null;
  archiveStatus?: { isArchived: boolean; isAccessible: boolean } | null;
  fights?: V2Fight[] | null;
  masterData?: {
    lang?: string | null;
    abilities?: V2Ability[] | null;
    actors?: V2Actor[] | null;
  } | null;
  phases?: {
    encounterID: number;
    separatesWipes?: boolean | null;
    phases?: { id: number; name: string; isIntermission?: boolean | null }[] | null;
  }[] | null;
}

/**
 * An event as v2 sends it: actors and abilities by id. With includeResources the HP comes as
 * sourceResources / targetResources, named as in v1 (seen in a live report, 2026-12-11).
 * A flat "absorb" is the amount a shield took, not HP.
 */
export interface V2Event {
  timestamp: number;
  type: string;
  fight?: number;
  sourceID?: number;
  targetID?: number;
  abilityGameID?: number;
  /**
   * A death: the ability that killed the player (the target). Named as FFLogs' v2 death events
   * are expected to name it; not checked against a live report.
   */
  killingAbilityGameID?: number;
  [field: string]: unknown;
}

export interface V2EventsPage {
  data: V2Event[] | null;
  nextPageTimestamp: number | null;
}

/** A report in v1 shape, with what the events of it need to be translated too. */
export interface TranslatedReport extends ProcessedReportFightsResponse {
  /** FFLogs keeps archived reports' events for subscribers only. */
  archived?: boolean;
  /**
   * Not public on FFLogs ("private" or "unlisted"): its data is shown to others only with the
   * user's explicit consent (FFLogs API terms, 5c).
   */
  private: boolean;
  /** v1 events named their ability: v2 ones give its id, looked up here. */
  abilities: V2Ability[];
  /** The report ids of the party's players and pets, for sourceIsFriendly. */
  friendlyIds: number[];
}

/** A v2 report as the v1 fights answer the app was written for. */
export function toReportFights(report: V2Report): TranslatedReport {
  const fights = report.fights || [];
  const actors = report.masterData?.actors || [];
  const zone = report.zone || null;

  const players = new Map<number, ActorFightInstance[]>();
  const friendlyPets = new Map<number, ActorFightInstance[]>();
  const enemies = new Map<number, ActorFightInstance[]>();
  const enemyPets = new Map<number, ActorFightInstance[]>();
  const note = (map: Map<number, ActorFightInstance[]>, id: number, instance: ActorFightInstance) =>
    map.set(id, [...(map.get(id) || []), instance]);

  for (const f of fights) {
    (f.friendlyPlayers || []).forEach(id => note(players, id, { id: f.id }));
    (f.friendlyPets || []).forEach(p => note(friendlyPets, p.id, { id: f.id }));
    (f.enemyNPCs || []).forEach(n => note(enemies, n.id, fightInstance(f.id, n)));
    (f.enemyPets || []).forEach(p => note(enemyPets, p.id, fightInstance(f.id, p)));
  }

  const actor = (a: V2Actor, type: string, inFights: ActorFightInstance[]): Actor => ({
    id: a.id,
    guid: a.gameID,
    name: a.name || "",
    type: type as ActorType,
    fights: inFights,
  });
  const pet = (a: V2Actor, inFights: ActorFightInstance[]): Pet => ({
    ...actor(a, ActorType.PET, inFights),
    petOwner: a.petOwner ?? 0,
  });

  const playerIds = new Set(actors.filter(a => a.type === "Player").map(a => a.id));
  // a pet of a player is the party's, whether or not a fight lists it
  const isFriendlyPet = (a: V2Actor) =>
    a.type === "Pet" && (friendlyPets.has(a.id) || (a.petOwner != null && playerIds.has(a.petOwner)));

  const result: TranslatedReport = {
    title: report.title || "",
    owner: "",
    start: report.startTime,
    end: report.endTime,
    zone: zone?.id ?? 0,
    lang: (report.masterData?.lang || ReportLanguage.UNKNOWN) as ReportLanguage,
    processing: false,
    fights: fights.map(f => toFight(f, zone)),
    // with their server, so the user's own character can be told from a namesake on another one
    friendlies: actors.filter(a => a.type === "Player").map(a => ({
      ...actor(a, a.subType, players.get(a.id) || []),
      ...(a.server ? { server: a.server } : {}),
    })),
    friendlyPets: actors.filter(isFriendlyPet).map(a => pet(a, friendlyPets.get(a.id) || [])),
    enemies: actors
      .filter(a => a.type === "NPC" || (a.type !== "Player" && a.type !== "Pet" && enemies.has(a.id)))
      .map(a => actor(a, a.subType === "Boss" ? ActorType.BOSS : ActorType.NPC, enemies.get(a.id) || [])),
    enemyPets: actors
      .filter(a => a.type === "Pet" && !isFriendlyPet(a))
      .map(a => pet(a, enemyPets.get(a.id) || [])),
    phases: (report.phases || []).map(toPhase),
    archived: !!report.archiveStatus?.isArchived && !report.archiveStatus?.isAccessible,
    // unknown counts as not public
    private: report.visibility !== "public",
    abilities: report.masterData?.abilities || [],
    friendlyIds: [],
  };
  result.friendlyIds = [...result.friendlies, ...result.friendlyPets].map(a => a.id);
  return result;
}

function fightInstance(fight: number, actor: V2FightActor): ActorFightInstance {
  const instance: ActorFightInstance = { id: fight };
  if (actor.instanceCount != null) {
    instance.instances = actor.instanceCount;
  }
  if (actor.groupCount != null) {
    instance.groups = actor.groupCount;
  }
  return instance;
}

function toFight(f: V2Fight, zone: { id: number; name: string } | null): Fight & { inProgress?: boolean } {
  const fight: Fight & { inProgress?: boolean } = {
    id: f.id,
    boss: f.encounterID || 0,
    name: f.name || "",
    // v2 has the report's zone only; v1 gave each fight its zone, which was the same
    zoneID: zone?.id ?? 0,
    zoneName: zone?.name ?? "",
    start_time: f.startTime,
    end_time: f.endTime,
  };
  if (f.difficulty != null) {
    fight.difficulty = f.difficulty;
  }
  if (f.size != null) {
    fight.size = f.size;
  }
  if (f.kill != null) {
    fight.kill = f.kill;
  }
  if (f.standardComposition != null) {
    fight.standardComposition = f.standardComposition;
  }
  // v1 gave the percentages times 100 (4523 for 45.23 %): the app divides them
  if (f.bossPercentage != null) {
    fight.bossPercentage = Math.round(f.bossPercentage * 100);
  }
  if (f.fightPercentage != null) {
    fight.fightPercentage = Math.round(f.fightPercentage * 100);
  }
  if (f.lastPhase != null) {
    fight.lastPhaseForPercentageDisplay = f.lastPhase;
  }
  if (f.inProgress) {
    fight.inProgress = true;
  }
  return fight;
}

function toPhase(p: NonNullable<V2Report["phases"]>[number]): Phase {
  return {
    boss: p.encounterID,
    phases: (p.phases || []).slice().sort((a, b) => a.id - b.id).map(it => it.name),
  };
}

/** True when a fight of the report is still being logged: its list will change. */
export function isLive(report: ProcessedReportFightsResponse): boolean {
  return (report.fights || []).some(f => (f as { inProgress?: boolean }).inProgress);
}

/**
 * v2 events as the v1 ones the collectors read: the ability by name and type, and whether source
 * and target are the party's. Their HP (sourceResources / targetResources) is already v1's.
 */
export function toEvents(events: V2Event[], report: Pick<TranslatedReport, "abilities" | "friendlyIds">): BaseEventFields[] {
  const abilities = new Map(report.abilities.map(a => [a.gameID, a]));
  const friendly = new Set(report.friendlyIds);
  return events.map(e => toEvent(e, abilities, friendly));
}

function toEvent(e: V2Event, abilities: Map<number, V2Ability>, friendly: Set<number>): BaseEventFields {
  const event: Record<string, unknown> = { ...e };
  if (typeof e.abilityGameID === "number") {
    const ability = abilities.get(e.abilityGameID);
    event.ability = {
      guid: e.abilityGameID,
      name: ability?.name ?? "",
      type: abilityType(ability?.type),
      abilityIcon: ability?.icon ?? "",
    };
  }
  // a death names the ability that killed by its id too: translated the same way
  if (typeof e.killingAbilityGameID === "number" && e.killingAbilityGameID > 0) {
    const killing = abilities.get(e.killingAbilityGameID);
    event.killingAbility = { guid: e.killingAbilityGameID, name: killing?.name ?? "" };
  }
  event.sourceIsFriendly = typeof e.sourceID === "number" && friendly.has(e.sourceID);
  event.targetIsFriendly = typeof e.targetID === "number" && friendly.has(e.targetID);
  return event as unknown as BaseEventFields;
}

function abilityType(type: string | undefined): AbilityType {
  const value = Number(type);
  return (Number.isFinite(value) ? value : 0) as AbilityType;
}
