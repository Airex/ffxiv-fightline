import type { Translation } from "../../Models";
import {
  ActionKind,
  CompiledGrant,
  GCD_GROUP,
  Grant,
  JobDef,
  MainStat,
  POTION,
  RawJob,
  RawPotion,
  RotationAction,
  RotationJob,
  RotationResource,
  RotationStatus,
} from "../model";
import potionData from "../data/potions.json";

/** A potion's animation is longer than an ability's: about this many seconds before the next action. */
export const POTION_LOCK = 1.1;

const POTION_NAME: Translation = { en: "Potion", de: "Arznei", fr: "Médicament", ja: "薬品", cn: "药品" };

const POTION_ICON: Record<MainStat, string> = {
  Strength: "22447_Strength",
  Dexterity: "22448_Dexterity",
  Intelligence: "22450_Intelligence",
  Mind: "22451_Mind",
};

const ICONS = "/assets/images/ffhqicons";

/** A job's data is loaded when the job is opened, not with the page. */
const LOADERS: Record<string, () => Promise<{ def: JobDef; raw: RawJob }>> = {
  PLD: async () => ({ def: (await import("./PLD")).PLD, raw: (await import("../data/PLD.json")).default as RawJob }),
  WAR: async () => ({ def: (await import("./WAR")).WAR, raw: (await import("../data/WAR.json")).default as RawJob }),
  DRK: async () => ({ def: (await import("./DRK")).DRK, raw: (await import("../data/DRK.json")).default as RawJob }),
  GNB: async () => ({ def: (await import("./GNB")).GNB, raw: (await import("../data/GNB.json")).default as RawJob }),
};

/** The jobs the rotation planner knows. */
export const ROTATION_JOBS = Object.keys(LOADERS);

const loaded = new Map<string, Promise<RotationJob>>();

export function loadRotationJob(job: string): Promise<RotationJob> {
  if (!LOADERS[job]) {
    return Promise.reject(new Error(`No rotation data for ${job}`));
  }
  if (!loaded.has(job)) {
    loaded.set(job, LOADERS[job]().then(({ def, raw }) => compileJob(def, raw, potionData as RawPotion[])));
  }
  return loaded.get(job);
}

function iconOf(folder: string, prefix: string, name: string): string {
  return `${ICONS}/${encodeURIComponent(folder)}/${prefix}_${encodeURIComponent(name.replace(": ", "_"))}.png`;
}

/** Joins the game data of a job with its model, checking that they fit together. */
export function compileJob(def: JobDef, raw: RawJob, allPotions: RawPotion[]): RotationJob {
  const fail = (text: string): never => {
    throw new Error(`${def.job}: ${text}`);
  };
  const statusIndex = (id: string) => {
    const index = def.statuses.findIndex((s) => s.id === id);
    return index < 0 ? fail(`no status "${id}"`) : index;
  };
  const resources: RotationResource[] = def.resources.map((r, index) => ({ ...r, index, maxStatus: r.maxWith ? statusIndex(r.maxWith.status) : -1 }));
  const resourceIndex = (id: string) => {
    const index = resources.findIndex((r) => r.id === id);
    return index < 0 ? fail(`no resource "${id}"`) : index;
  };
  const statuses: RotationStatus[] = def.statuses.map((s, index) => ({
    ...s,
    index,
    name: raw.statuses.find((r) => r.id === s.raw)?.name ?? fail(`no status ${s.raw} in the game data`),
    onGcdGain: (s.onGcd || []).map((g) => ({ resource: resourceIndex(g.resource), amount: g.amount })),
    fullIndex: s.full ? statusIndex(s.full) : -1,
  }));
  const grants = (list: Grant[] | undefined): CompiledGrant[] =>
    (list || []).map((g) => ({
      status: statusIndex(g.status),
      delay: g.delay || 0,
      option: g.option,
      whenStatus: g.whenStatus ? statusIndex(g.whenStatus) : -1,
      addStack: !!g.addStack,
      extend: g.extend || 0,
    }));

  // one recast timer for each group of the game data that an action of the model is in
  const groups = new Map<number, number>();
  const groupIndex = (group: number) => {
    if (!groups.has(group)) {
      groups.set(group, groups.size);
    }
    return groups.get(group);
  };
  const gains = (list: { resource: string; amount: number }[] | undefined) =>
    (list || []).map((g) => ({ resource: resourceIndex(g.resource), amount: g.amount }));

  const actions: RotationAction[] = def.actions.map((spec) => {
    const data = raw.actions.find((a) => a.id === spec.id) ?? fail(`no action ${spec.id} in the game data`);
    // a weaponskill with a recast of its own (Gnashing Fang) is on the global cooldown too
    const gcd = data.group === GCD_GROUP || data.group2 === GCD_GROUP;
    const comboFrom = spec.noCombo ? 0 : data.comboFrom;
    return {
      id: spec.id,
      name: data.name,
      icon: data.role ? iconOf(def.roleIcons, def.roleIcons, data.name.en) : iconOf(def.icons, "pve", data.name.en),
      kind: data.kind.toLowerCase() as ActionKind,
      gcd,
      recast: data.recast,
      global: data.group === GCD_GROUP ? data.recast : gcd ? 2.5 : 0,
      cast: data.cast,
      charges: Math.max(1, data.charges),
      cd: data.group === GCD_GROUP ? -1 : groupIndex(data.group),
      lock: spec.lock || 0,
      potency: spec.potency || 0,
      comboFrom,
      comboPotency: comboFrom ? spec.combo?.potency ?? spec.potency ?? 0 : 0,
      comboGain: comboFrom ? gains(spec.combo?.gain) : [],
      comboGrant: comboFrom ? grants(spec.combo?.grant) : [],
      comboStarter: false,
      preservesCombo: data.preservesCombo,
      chain: -1,
      // an action the game swaps in for the one before it can only be its next step
      mustCombo: !data.player && !!comboFrom,
      when: (spec.when || []).map((v) => ({ ...v, status: statusIndex(v.status) })),
      critical: !!spec.critical,
      direct: !!spec.direct,
      reduce: [],
      targets: spec.targets,
      needsTarget: !!(spec.potency || spec.dot || spec.hits?.length),
      requires: (spec.requires || []).map((r) => ({ status: statusIndex(r.status), stacks: r.stacks || 0, not: !!r.not })),
      cost: (spec.cost || []).map((c) => ({
        resource: resourceIndex(c.resource),
        amount: c.amount,
        freeWith: c.freeWith ? statusIndex(c.freeWith) : -1,
      })),
      gain: gains(spec.gain),
      grant: grants(spec.grant),
      consume: (spec.consume || []).map(statusIndex),
      hits: spec.hits || [],
      pet: !!spec.pet,
      dot: spec.dot,
      options: spec.options || [],
      utility: !!spec.utility,
      spec,
    };
  });
  for (const action of actions) {
    action.comboStarter = actions.some((other) => other.comboFrom === action.id);
    action.reduce = (action.spec.reduce || []).map((r) => ({
      cd: actions.find((a) => a.id === r.action)?.cd ?? fail(`no action ${r.action} to shorten the recast of`),
      seconds: r.seconds,
    }));
  }
  // the combos of the job: actions tied by "continues from", each group a chain of its own
  const chainKeeps: boolean[] = [];
  for (const action of actions) {
    if (action.chain >= 0 || !(action.comboFrom || action.comboStarter)) {
      continue;
    }
    const chain = chainKeeps.length;
    const members = [action];
    for (let i = 0; i < members.length; i++) {
      members[i].chain = chain;
      for (const other of actions) {
        if (other.chain < 0 && !members.includes(other) && (other.comboFrom === members[i].id || members[i].comboFrom === other.id)) {
          members.push(other);
        }
      }
    }
    chainKeeps.push(members.every((m) => m.preservesCombo));
  }

  const potions = allPotions.filter((p) => p.stat === def.mainStat);
  const medicated = statuses.find((s) => s.potion);
  if (potions.length && medicated) {
    actions.push({
      id: POTION,
      name: POTION_NAME,
      icon: `${ICONS}/Medicine/${POTION_ICON[def.mainStat]}.png`,
      kind: "item",
      gcd: false,
      recast: potions[0].recast,
      global: 0,
      cast: 0,
      charges: 1,
      cd: groupIndex(POTION),
      lock: POTION_LOCK,
      potency: 0,
      comboFrom: 0,
      comboPotency: 0,
      comboGain: [],
      comboGrant: [],
      comboStarter: false,
      preservesCombo: true,
      chain: -1,
      mustCombo: false,
      when: [],
      critical: false,
      direct: false,
      reduce: [],
      needsTarget: false,
      requires: [],
      cost: [],
      gain: [],
      grant: [{ status: medicated.index, delay: 0, whenStatus: -1, addStack: false, extend: 0 }],
      consume: [],
      hits: [],
      pet: false,
      options: [],
      utility: false,
      spec: { id: POTION },
    });
  }

  return {
    def,
    job: def.job,
    version: raw.version,
    actions,
    byId: new Map(actions.map((a) => [a.id, a])),
    statuses,
    resources,
    groups: groups.size,
    chainKeeps,
    potions,
  };
}
