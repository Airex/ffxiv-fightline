import { cleanGear } from "./GearSet";
import { IJobStats } from "./Models";

/** Where the parties of this browser are kept. */
export const PARTIES_KEY = "parties";

/** Where a member's stats for a job came from. */
export type PartyStatsSource = "manual" | "plan";

/** A member's stats for one job. */
export interface MemberJob {
  stats: IJobStats;
  source: PartyStatsSource;
  /** When the stats were last set, in milliseconds since 1970 as Date.now(). */
  updatedAt: number;
}

export interface PartyMember {
  id: string;
  /** The character's name, as plans and FFLogs show it. */
  name: string;
  server?: string;
  /** The job the member is added to a plan as. */
  mainJob: string;
  /** The member's stats by job, for the jobs the member plays. */
  jobs: Record<string, MemberJob>;
}

export interface Party {
  id: string;
  name: string;
  members: PartyMember[];
}

export interface PartyStorage {
  version: 1;
  parties: Party[];
  /** The party the panels open on. */
  selected?: string;
}

/** A job of a plan, as a party is made from it or adds to it. */
export interface PlanJob {
  /** The job's abbreviation in English, as jobs are added by. */
  job: string;
  /** The player's name, if the plan has one. */
  actorName?: string;
  /** The job's full name, for a member the plan has no player name for. */
  fullName: string;
  stats: IJobStats;
}

/** A job to add to a plan for a member. */
export interface JobToAdd {
  name: string;
  actorName: string;
  stats?: IJobStats;
}

/** Points to one member of one party. */
export interface MemberRef {
  partyId: string;
  memberId: string;
}

export function newId(): string {
  const c = (globalThis as { crypto?: { randomUUID?: () => string } }).crypto;
  return c?.randomUUID ? c.randomUUID() : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export function emptyParties(): PartyStorage {
  return { version: 1, parties: [] };
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const text = (v: unknown): string => (typeof v === "string" ? v.trim() : "");

/** A job's stats from anything stored, other people's plans too: only finite numbers and a gear set that is one. */
export function readStats(v: unknown): IJobStats {
  const stats: IJobStats = {};
  if (isObject(v)) {
    Object.entries(v).forEach(([k, value]) => {
      if (k !== "gear" && typeof value === "number" && Number.isFinite(value)) {
        stats[k as Exclude<keyof IJobStats, "gear">] = value;
      }
    });
    const gear = cleanGear(v.gear);
    if (gear) {
      stats.gear = gear;
    }
  }
  return stats;
}

/**
 * The parties as stored, whatever is stored: an entry that cannot be read is left out, so a
 * broken value never stops the panels that list the parties from opening.
 */
export function readParties(raw: unknown): PartyStorage {
  if (!isObject(raw) || !Array.isArray(raw.parties)) {
    return emptyParties();
  }
  const parties: Party[] = raw.parties.filter(isObject).map((p) => ({
    id: text(p.id) || newId(),
    name: text(p.name),
    members: (Array.isArray(p.members) ? p.members : []).filter(isObject).map((m) => {
      const jobs: Record<string, MemberJob> = {};
      if (isObject(m.jobs)) {
        Object.entries(m.jobs).forEach(([job, j]) => {
          if (isObject(j)) {
            jobs[job] = {
              stats: readStats(j.stats),
              source: j.source === "plan" ? "plan" : "manual",
              updatedAt: typeof j.updatedAt === "number" ? j.updatedAt : 0,
            };
          }
        });
      }
      const server = text(m.server);
      return {
        id: text(m.id) || newId(),
        name: text(m.name),
        ...(server ? { server } : {}),
        mainJob: text(m.mainJob) || Object.keys(jobs)[0] || "",
        jobs,
      };
    }).filter((m) => !!m.mainJob),
  }));
  const selected = text(raw.selected);
  return { version: 1, parties, ...(parties.some((p) => p.id === selected) ? { selected } : {}) };
}

export function cloneParties(storage: PartyStorage): PartyStorage {
  return JSON.parse(JSON.stringify(storage));
}

export function sameParties(a: PartyStorage, b: PartyStorage): boolean {
  return JSON.stringify(a.parties) === JSON.stringify(b.parties);
}

/** The party the panels open on: the one chosen last, else the first. */
export function selectedParty(storage: PartyStorage): Party | undefined {
  return storage.parties.find((p) => p.id === storage.selected) || storage.parties[0];
}

/** A name no party has yet: "Party", else "Party 2", "Party 3"… */
export function uniquePartyName(base: string, parties: readonly Party[]): string {
  const taken = new Set(parties.map((p) => p.name.toLocaleLowerCase()));
  if (!taken.has(base.toLocaleLowerCase())) {
    return base;
  }
  let n = 2;
  while (taken.has(`${base} ${n}`.toLocaleLowerCase())) {
    n++;
  }
  return `${base} ${n}`;
}

export function createParty(name: string, members: PartyMember[] = []): Party {
  return { id: newId(), name, members };
}

export function createMember(name: string, job: string, stats?: IJobStats, source: PartyStatsSource = "manual", now = Date.now()): PartyMember {
  return {
    id: newId(),
    name,
    mainJob: job,
    jobs: stats ? { [job]: { stats: { ...stats }, source, updatedAt: now } } : {},
  };
}

/** The member with the stats of a job set. */
export function setMemberJob(member: PartyMember, job: string, stats: IJobStats, source: PartyStatsSource, now = Date.now()): PartyMember {
  return { ...member, jobs: { ...member.jobs, [job]: { stats: { ...stats }, source, updatedAt: now } } };
}

/** The member without a job. The main job moves to another of the member's jobs, if there is one. */
export function removeMemberJob(member: PartyMember, job: string): PartyMember {
  const jobs = { ...member.jobs };
  delete jobs[job];
  const mainJob = member.mainJob === job ? Object.keys(jobs)[0] || member.mainJob : member.mainJob;
  return { ...member, jobs, mainJob };
}

const sameName = (a: string | undefined, b: string | undefined) =>
  !!a && !!b && a.trim().toLocaleLowerCase() === b.trim().toLocaleLowerCase();

/** The member a plan's player is: the same name, and of those preferably one who plays the job. */
export function findMember(parties: readonly Party[], actorName: string | undefined, job?: string): (MemberRef & { member: PartyMember }) | undefined {
  const found = parties.flatMap((p) => p.members.filter((m) => sameName(m.name, actorName)).map((member) => ({ partyId: p.id, memberId: member.id, member })));
  return found.find((f) => job && f.member.jobs[job]) || found[0];
}

/** The stats a saved party has for the plan's player on the job, and that party's name; undefined without any. */
export function partyStatsOf(storage: PartyStorage, actorName: string | undefined, job: string): { party: string; stats: IJobStats } | undefined {
  const found = findMember(storage.parties, actorName, job);
  const stats = found?.member.jobs[job]?.stats;
  return stats && { party: storage.parties.find((p) => p.id === found.partyId).name, stats };
}

export function getMember(storage: PartyStorage, ref: MemberRef): PartyMember | undefined {
  return storage.parties.find((p) => p.id === ref.partyId)?.members.find((m) => m.id === ref.memberId);
}

/** The storage with one member changed. */
export function updateMember(storage: PartyStorage, ref: MemberRef, change: (m: PartyMember) => PartyMember): PartyStorage {
  return {
    ...storage,
    parties: storage.parties.map((p) =>
      p.id !== ref.partyId ? p : { ...p, members: p.members.map((m) => (m.id === ref.memberId ? change(m) : m)) }),
  };
}

/** The jobs to add to a plan for a party: each member as their main job, with its stats. */
export function jobsToAdd(members: readonly PartyMember[]): JobToAdd[] {
  return members.map((m) => ({ name: m.mainJob, actorName: m.name, stats: m.jobs[m.mainJob]?.stats }));
}

/** What replacing a plan's party with a saved one does to the plan's jobs. */
export interface PartyReplacement {
  /** Jobs of the plan kept with their uses, each becoming the member's: their name and stats. */
  keep: { id: string; member: JobToAdd }[];
  /** Jobs of the plan no member plays, removed with their uses. */
  remove: string[];
  /** Members the plan has no job for, added. */
  add: JobToAdd[];
}

/**
 * How a saved party replaces a plan's party. A job of the plan is kept when a member plays it
 * (their main job); of two jobs alike, the one with the member's name is kept first.
 */
export function replacePartyOf(
  members: readonly JobToAdd[],
  plan: readonly { id: string; job: string; actorName?: string }[]
): PartyReplacement {
  const kept = new Map<JobToAdd, string>();
  const taken = new Set<string>();
  const pair = (match: (m: JobToAdd, j: (typeof plan)[number]) => boolean) =>
    members.forEach((m) => {
      if (kept.has(m)) {
        return;
      }
      const job = plan.find((j) => !taken.has(j.id) && match(m, j));
      if (job) {
        kept.set(m, job.id);
        taken.add(job.id);
      }
    });
  // the job with the member's name first, then any job of theirs
  pair((m, j) => j.job === m.name && sameName(j.actorName, m.actorName));
  pair((m, j) => j.job === m.name);
  return {
    keep: members.filter((m) => kept.has(m)).map((member) => ({ id: kept.get(member), member })),
    remove: plan.filter((j) => !taken.has(j.id)).map((j) => j.id),
    add: members.filter((m) => !kept.has(m)),
  };
}

/** A new party with a member for every job of a plan. A job without a player is named after the job. */
export function partyFromPlan(name: string, plan: readonly PlanJob[], now = Date.now()): Party {
  return createParty(name, plan.map((j) => createMember(j.actorName || j.fullName, j.job, j.stats, "plan", now)));
}

/**
 * The party with the stats of a plan's jobs: a member with the name of the plan's player gets the
 * job's stats, and a player the party lacks is added. A job without a player is the member who
 * plays it as their main job, when only one does.
 */
export function updatePartyFromPlan(party: Party, plan: readonly PlanJob[], now = Date.now()): { party: Party; added: number; updated: number } {
  let members = party.members.slice();
  let added = 0;
  let updated = 0;
  const used = new Set<string>();
  plan.forEach((j) => {
    let member = members.find((m) => !used.has(m.id) && sameName(m.name, j.actorName));
    if (!member && !j.actorName) {
      const playing = members.filter((m) => !used.has(m.id) && m.mainJob === j.job);
      member = playing.length === 1 ? playing[0] : undefined;
    }
    if (member) {
      const changed = setMemberJob(member, j.job, j.stats, "plan", now);
      members = members.map((m) => (m.id === member.id ? changed : m));
      used.add(member.id);
      updated++;
    } else {
      const made = createMember(j.actorName || j.fullName, j.job, j.stats, "plan", now);
      members.push(made);
      used.add(made.id);
      added++;
    }
  });
  return { party: { ...party, members }, added, updated };
}

/** The members whose name a plan has: they are in it already. */
/** The jobs of the plan a member plays: those with the member's name. */
export function jobsOfMember<T extends { actorName?: string }>(member: PartyMember, plan: readonly T[]): T[] {
  return plan.filter((j) => sameName(j.actorName, member.name));
}

export function membersInPlan(members: readonly PartyMember[], plan: readonly { actorName?: string; job: string }[]): Set<string> {
  return new Set(members.filter((m) => plan.some((j) => sameName(j.actorName, m.name))).map((m) => m.id));
}

/** The part of the local storage the parties need. */
export interface PartyStore {
  getObject<T>(key: string): T;
  setObject(key: string, value: object): void;
}

export function loadParties(store: PartyStore): PartyStorage {
  return readParties(store.getObject<unknown>(PARTIES_KEY));
}

export function saveParties(store: PartyStore, storage: PartyStorage): void {
  store.setObject(PARTIES_KEY, storage);
}
