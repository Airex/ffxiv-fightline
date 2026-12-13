import type { Translation } from "../../Models";
import {
  ActionKind,
  CompiledGain,
  CompiledGrant,
  Gain,
  GCD_GROUP,
  Grant,
  JobDef,
  MainStat,
  POSITIONAL,
  POTION,
  RawJob,
  RawPotion,
  Requirement,
  CompiledRequirement,
  RotationAction,
  RotationJob,
  RotationResource,
  RotationStatus,
} from "../model";
import potionData from "../data/potions.json";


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
  MNK: async () => ({ def: (await import("./MNK")).MNK, raw: (await import("../data/MNK.json")).default as RawJob }),
  DRG: async () => ({ def: (await import("./DRG")).DRG, raw: (await import("../data/DRG.json")).default as RawJob }),
  NIN: async () => ({ def: (await import("./NIN")).NIN, raw: (await import("../data/NIN.json")).default as RawJob }),
  SAM: async () => ({ def: (await import("./SAM")).SAM, raw: (await import("../data/SAM.json")).default as RawJob }),
  RPR: async () => ({ def: (await import("./RPR")).RPR, raw: (await import("../data/RPR.json")).default as RawJob }),
  VPR: async () => ({ def: (await import("./VPR")).VPR, raw: (await import("../data/VPR.json")).default as RawJob }),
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
  const resources: RotationResource[] = def.resources.map((r, index) => ({
    ...r,
    index,
    maxStatus: r.maxWith ? statusIndex(r.maxWith.status) : -1,
    needsStatus: r.needs ? statusIndex(r.needs) : -1,
  }));
  const resourceIndex = (id: string) => {
    const index = resources.findIndex((r) => r.id === id);
    return index < 0 ? fail(`no resource "${id}"`) : index;
  };
  const gain = (g: Gain): CompiledGain => ({
    resource: resourceIndex(g.resource),
    amount: g.amount,
    when: g.whenStatus === undefined ? [] : [g.whenStatus].flat().map(statusIndex),
    onCritical: !!g.onCritical,
  });
  const gains = (list: Gain[] | undefined) => (list || []).map(gain);
  const statuses: RotationStatus[] = def.statuses.map((s, index) => ({
    ...s,
    index,
    name: raw.statuses.find((r) => r.id === s.raw)?.name ?? fail(`no status ${s.raw} in the game data`),
    onGcdGain: gains(s.onGcd),
    fullIndex: s.full ? statusIndex(s.full) : -1,
    others: s.group ? def.statuses.map((o, i) => (o.group === s.group && i !== index ? i : -1)).filter((i) => i >= 0) : [],
    tickGain: gains(s.tick?.gain),
  }));
  const grants = (list: Grant[] | undefined): CompiledGrant[] =>
    (list || []).map((g) => ({
      status: statusIndex(g.status),
      delay: g.delay || 0,
      option: g.option,
      whenStatus: g.whenStatus ? statusIndex(g.whenStatus) : -1,
      unlessStatus: g.unlessStatus ? statusIndex(g.unlessStatus) : -1,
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
  // the follow-ups actions ready for each other
  const ready: { id: string; by: number; weave: boolean }[] = [];
  for (const spec of def.actions) {
    for (const id of spec.readies || []) {
      if (!ready.some((r) => r.id === id)) {
        ready.push({ id, by: spec.id, weave: false });
      }
    }
  }
  const readyIndex = (id: string) => {
    const index = ready.findIndex((r) => r.id === id);
    return index < 0 ? fail(`nothing readies "${id}"`) : index;
  };

  const actions: RotationAction[] = def.actions.map((spec) => {
    const data = raw.actions.find((a) => a.id === spec.id) ?? fail(`no action ${spec.id} in the game data`);
    // a ninjutsu has the recast and the charges of the mudra that starts it
    const timer = spec.recastOf ? raw.actions.find((a) => a.id === spec.recastOf) ?? fail(`no action ${spec.recastOf} for the recast`) : data;
    // a weaponskill with a recast of its own (Gnashing Fang) is on the global cooldown too
    const gcd = !!spec.fixed || data.group === GCD_GROUP || data.group2 === GCD_GROUP;
    const comboFrom = spec.noCombo ? 0 : spec.comboFrom ?? data.comboFrom;
    const comboPotency = comboFrom ? spec.combo?.potency ?? spec.potency ?? 0 : 0;
    const requirement = (r: Requirement): CompiledRequirement => {
      const list = (r.all || r.any || [r.status]).map(statusIndex);
      return { status: list[0], statuses: list, all: !!r.all, stacks: r.stacks || 0, not: !!r.not };
    };
    const side = spec.positional;
    const other = spec.under ? raw.actions.find((a) => a.id === spec.under) ?? fail(`no action ${spec.under} to name it after`) : undefined;
    const name = other
      ? (Object.fromEntries(Object.entries(data.name).map(([lang, text]) => [lang, `${text} (${other.name[lang as keyof Translation]})`])) as unknown as Translation)
      : data.name;
    return {
      id: spec.id,
      name,
      icon: data.role ? iconOf(def.roleIcons, def.roleIcons, data.name.en) : iconOf(def.icons, "pve", spec.icon ?? data.name.en),
      kind: data.kind.toLowerCase() as ActionKind,
      gcd,
      recast: spec.recast ?? timer.recast,
      global: spec.fixed ? spec.fixed.global : spec.global ?? (data.group === GCD_GROUP ? data.recast : gcd ? 2.5 : 0),
      cast: spec.fixed ? spec.fixed.cast || 0 : spec.cast ?? data.cast,
      charges: Math.max(1, timer.charges),
      cd: spec.recastOf ? groupIndex(timer.group) : spec.fixed || data.group === GCD_GROUP ? -1 : groupIndex(data.group),
      lock: spec.lock || 0,
      potency: spec.potency || 0,
      comboFrom,
      comboAs: spec.comboAs ?? spec.id,
      comboPotency,
      comboGain: comboFrom ? gains(spec.combo?.gain) : [],
      comboGrant: comboFrom ? grants(spec.combo?.grant) : [],
      comboStarter: false,
      preservesCombo: data.preservesCombo,
      chain: -1,
      // an action the game swaps in for the one before it can only be its next step
      mustCombo: spec.mustCombo ?? (!data.player && !!comboFrom),
      when: (spec.when || []).map((v) => ({ ...v, status: statusIndex(v.status) })),
      critical: !!spec.critical,
      direct: !!spec.direct,
      reduce: [],
      targets: spec.targets,
      needsTarget: !!(spec.potency || spec.dot || spec.hits?.length),
      requires: (spec.requires || []).map(requirement),
      cost: (spec.cost || []).map((c) => ({
        resource: resourceIndex(c.resource),
        amount: c.amount,
        freeWith: c.freeWith ? statusIndex(c.freeWith) : -1,
        bonus: c.bonus || 0,
        all: !!c.all,
      })),
      ...(spec.gauges ? { gauges: { empty: (spec.gauges.empty || []).map(resourceIndex), notAllFull: (spec.gauges.notAllFull || []).map(resourceIndex) } } : {}),
      gain: gains(spec.gain),
      ...(side ? { positional: { potency: side.potency ?? spec.potency ?? 0, combo: side.combo ?? comboPotency } } : {}),
      ...(spec.spend ? { spend: { of: spec.spend.of.map(resourceIndex), exactly: spec.spend.exactly || 0, ...(spec.spend.gain ? { gain: gain(spec.spend.gain) } : {}) } } : {}),
      fixed: !!spec.fixed,
      readies: (spec.readies || []).map(readyIndex),
      needsReady: spec.needsReady ? readyIndex(spec.needsReady) : -1,
      grant: grants(spec.grant),
      consume: (spec.consume || []).map(statusIndex),
      hits: spec.hits || [],
      pet: !!spec.pet,
      dot: spec.dot,
      // a positional can be missed: a switch on the step says so
      options: [...(spec.options || []), ...(side ? [{ key: POSITIONAL, label: `rotation.option.${side.side}`, default: true }] : [])],
      utility: !!spec.utility,
      spec,
    };
  });
  // what only abilities need is woven right after the action that readied it
  ready.forEach((r, index) => {
    const users = actions.filter((a) => a.needsReady === index);
    r.weave = users.length > 0 && users.every((a) => !a.gcd);
  });
  for (const action of actions) {
    action.comboStarter = actions.some((other) => other.comboFrom === action.comboAs);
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
        const tied = (a: RotationAction, b: RotationAction) => a.comboFrom === b.comboAs || a.comboAs === b.id;
        if (other.chain < 0 && !members.includes(other) && (tied(other, members[i]) || tied(members[i], other))) {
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
      // a potion takes the time of an ability: The Balance's charts weave it with one at a 2 s global cooldown
      lock: 0,
      potency: 0,
      comboFrom: 0,
      comboAs: POTION,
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
      fixed: false,
      readies: [],
      needsReady: -1,
      grant: [{ status: medicated.index, delay: 0, whenStatus: -1, unlessStatus: -1, addStack: false, extend: 0 }],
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
    ready,
    potions,
  };
}
