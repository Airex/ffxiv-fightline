import type { Translation } from "../../Models";
import {
  ActionKind,
  GCD_GROUP,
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
  DRK: async () => ({ def: (await import("./DRK")).DRK, raw: (await import("../data/DRK.json")).default as RawJob }),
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
  const resources: RotationResource[] = def.resources.map((r, index) => ({ ...r, index }));
  const resourceIndex = (id: string) => {
    const index = resources.findIndex((r) => r.id === id);
    return index < 0 ? fail(`no resource "${id}"`) : index;
  };
  const statuses: RotationStatus[] = def.statuses.map((s, index) => ({
    ...s,
    index,
    name: raw.statuses.find((r) => r.id === s.raw)?.name ?? fail(`no status ${s.raw} in the game data`),
    onGcdGain: (s.onGcd || []).map((g) => ({ resource: resourceIndex(g.resource), amount: g.amount })),
  }));
  const statusIndex = (id: string) => {
    const index = statuses.findIndex((s) => s.id === id);
    return index < 0 ? fail(`no status "${id}"`) : index;
  };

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
    const gcd = data.group === GCD_GROUP;
    const comboFrom = spec.noCombo ? 0 : data.comboFrom;
    return {
      id: spec.id,
      name: data.name,
      icon: data.role ? iconOf(def.roleIcons, def.roleIcons, data.name.en) : iconOf(def.icons, "pve", data.name.en),
      kind: data.kind.toLowerCase() as ActionKind,
      gcd,
      recast: data.recast,
      cast: data.cast,
      charges: Math.max(1, data.charges),
      cd: gcd ? -1 : groupIndex(data.group),
      lock: spec.lock || 0,
      potency: spec.potency || 0,
      comboFrom,
      comboPotency: comboFrom ? spec.combo?.potency ?? spec.potency ?? 0 : 0,
      comboGain: comboFrom ? gains(spec.combo?.gain) : [],
      comboStarter: false,
      preservesCombo: data.preservesCombo,
      targets: spec.targets,
      needsTarget: !!(spec.potency || spec.dot || spec.hits?.length),
      requires: (spec.requires || []).map((r) => ({ status: statusIndex(r.status), stacks: r.stacks || 0 })),
      cost: (spec.cost || []).map((c) => ({
        resource: resourceIndex(c.resource),
        amount: c.amount,
        freeWith: c.freeWith ? statusIndex(c.freeWith) : -1,
      })),
      gain: gains(spec.gain),
      grant: (spec.grant || []).map((g) => ({ status: statusIndex(g.status), delay: g.delay || 0, option: g.option })),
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
      cast: 0,
      charges: 1,
      cd: groupIndex(POTION),
      lock: POTION_LOCK,
      potency: 0,
      comboFrom: 0,
      comboPotency: 0,
      comboGain: [],
      comboStarter: false,
      preservesCombo: true,
      needsTarget: false,
      requires: [],
      cost: [],
      gain: [],
      grant: [{ status: medicated.index, delay: 0 }],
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
    potions,
  };
}
