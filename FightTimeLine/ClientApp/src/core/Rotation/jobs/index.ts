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
import { statusIcon } from "../statusIcons";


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
  WHM: async () => ({ def: (await import("./WHM")).WHM, raw: (await import("../data/WHM.json")).default as RawJob }),
  SCH: async () => ({ def: (await import("./SCH")).SCH, raw: (await import("../data/SCH.json")).default as RawJob }),
  AST: async () => ({ def: (await import("./AST")).AST, raw: (await import("../data/AST.json")).default as RawJob }),
  SGE: async () => ({ def: (await import("./SGE")).SGE, raw: (await import("../data/SGE.json")).default as RawJob }),
  MNK: async () => ({ def: (await import("./MNK")).MNK, raw: (await import("../data/MNK.json")).default as RawJob }),
  DRG: async () => ({ def: (await import("./DRG")).DRG, raw: (await import("../data/DRG.json")).default as RawJob }),
  NIN: async () => ({ def: (await import("./NIN")).NIN, raw: (await import("../data/NIN.json")).default as RawJob }),
  SAM: async () => ({ def: (await import("./SAM")).SAM, raw: (await import("../data/SAM.json")).default as RawJob }),
  RPR: async () => ({ def: (await import("./RPR")).RPR, raw: (await import("../data/RPR.json")).default as RawJob }),
  VPR: async () => ({ def: (await import("./VPR")).VPR, raw: (await import("../data/VPR.json")).default as RawJob }),
  BRD: async () => ({ def: (await import("./BRD")).BRD, raw: (await import("../data/BRD.json")).default as RawJob }),
  MCH: async () => ({ def: (await import("./MCH")).MCH, raw: (await import("../data/MCH.json")).default as RawJob }),
  DNC: async () => ({ def: (await import("./DNC")).DNC, raw: (await import("../data/DNC.json")).default as RawJob }),
  BLM: async () => ({ def: (await import("./BLM")).BLM, raw: (await import("../data/BLM.json")).default as RawJob }),
  SMN: async () => ({ def: (await import("./SMN")).SMN, raw: (await import("../data/SMN.json")).default as RawJob }),
  RDM: async () => ({ def: (await import("./RDM")).RDM, raw: (await import("../data/RDM.json")).default as RawJob }),
  PCT: async () => ({ def: (await import("./PCT")).PCT, raw: (await import("../data/PCT.json")).default as RawJob }),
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
    underStatuses: (r.under || []).map((u) => ({ status: statusIndex(u.status), max: u.max })),
  }));
  const resourceIndex = (id: string) => {
    const index = resources.findIndex((r) => r.id === id);
    return index < 0 ? fail(`no resource "${id}"`) : index;
  };
  // the hidden counters of what comes by chance: one for each effect, shared by all that can bring it
  const procs: string[] = [];
  const procIndex = (key: string) => {
    if (!procs.includes(key)) {
      procs.push(key);
    }
    return procs.indexOf(key);
  };
  const gain = (g: Gain): CompiledGain => {
    const when = g.whenStatus === undefined ? [] : [g.whenStatus].flat().map(statusIndex);
    const resource = resourceIndex(g.resource);
    return {
      resource,
      amount: g.amount,
      when,
      onCritical: !!g.onCritical,
      chance: g.chance ?? -1,
      proc: g.chance !== undefined ? procIndex(`gain:${resource}:${g.amount}:${when.join(",")}`) : -1,
      // (by the stacks of a status: the MP of an ice spell under Umbral Ice)
      ...(g.byStacks ? { byStacks: { status: statusIndex(g.byStacks.status), amount: g.byStacks.amount } } : {}),
    };
  };
  const gains = (list: Gain[] | undefined) => (list || []).map(gain);
  const gameStatus = (id: number) => raw.statuses.find((r) => r.id === id);
  const statuses: RotationStatus[] = def.statuses.map((s, index) => ({
    ...s,
    index,
    // a status the game has no row for carries the name of an action
    name: s.nameOf
      ? raw.actions.find((a) => a.id === s.nameOf)?.name ?? fail(`no action ${s.nameOf} to name status "${s.id}" after`)
      : gameStatus(s.raw)?.name ?? fail(`no status ${s.raw} in the game data`),
    // (one named after an action gets that action's icon once the actions are there)
    ...(!s.nameOf && gameStatus(s.raw)?.icon
      ? {
          icon: statusIcon(gameStatus(s.raw), s.stacks ?? gameStatus(s.raw).maxStacks),
          gameIcon: { icon: gameStatus(s.raw).icon, maxStacks: gameStatus(s.raw).maxStacks },
        }
      : {}),
    onGcdGain: gains(s.onGcd),
    fullIndex: s.full ? statusIndex(s.full) : -1,
    emptiedIndex: s.emptied ? statusIndex(s.emptied) : -1,
    others: s.group ? def.statuses.map((o, i) => (o.group === s.group && i !== index ? i : -1)).filter((i) => i >= 0) : [],
    tickGain: gains(s.tick?.gain),
    tickProc: s.tick?.chance !== undefined ? procIndex(`tick:${s.tick.proc ?? s.id}`) : -1,
    // filled in once the actions have their recast groups
    tickReduce: [],
    ...(s.leaves ? { leavesTo: { status: statusIndex(s.leaves.status), resource: resourceIndex(s.leaves.stacksFrom) } } : {}),
    ...(s.hastePer ? { hasteGauge: { resource: resourceIndex(s.hastePer.resource), haste: s.hastePer.haste } } : {}),
    // what it makes of the actions of each aspect (Astral Fire, Umbral Ice), with the gauges of the costs
    ...(s.aspects
      ? {
          aspectRules: Object.fromEntries(
            Object.entries(s.aspects).map(([aspect, rule]) => [
              aspect,
              {
                ...(rule.damage ? { damage: rule.damage } : {}),
                ...(rule.cast ? { cast: rule.cast } : {}),
                ...(rule.cost
                  ? { cost: { resource: resourceIndex(rule.cost.resource), factor: rule.cost.factor, spare: rule.cost.spare ? resourceIndex(rule.cost.spare) : -1 } }
                  : {}),
              },
            ])
          ),
        }
      : {}),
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
      ...(g.chance !== undefined ? { chance: g.chance, proc: procIndex(`grant:${g.status}`) } : {}),
      ...(g.stacksFrom
        ? { stacksFrom: { resource: g.stacksFrom.resource ? resourceIndex(g.stacksFrom.resource) : -1, status: g.stacksFrom.status ? statusIndex(g.stacksFrom.status) : -1 } }
        : {}),
      ...(g.bySpend ? { bySpend: true } : {}),
      ...(g.atLeast ? { atLeast: { resource: resourceIndex(g.atLeast.resource), amount: g.atLeast.amount } } : {}),
      ...(g.stacks !== undefined ? { stacks: g.stacks } : {}),
      // (what makes a grant by chance sure, or changes its chance: Verfire Ready)
      ...(g.sureWith ? { sureWith: statusIndex(g.sureWith) } : {}),
      ...(g.chanceWhen ? { chanceWhen: { less: resourceIndex(g.chanceWhen.less), than: resourceIndex(g.chanceWhen.than), chance: g.chanceWhen.chance } } : {}),
      // (only at a count of the status it names; at the end of a cast: the Paradox marker, Enochian)
      ...(g.whenStacks !== undefined ? { whenStacks: g.whenStacks } : {}),
      ...(g.landed ? { landed: true } : {}),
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
  /**
   * What a search counts the potency (`damage`) or the cast time (`cast`) of an action of an aspect
   * times (`RotationAction.aspect`): the last factor the status it needs gives its aspect, when that
   * one gives one (Fire IV under Astral Fire III); for one that needs no status, the lowest factor any
   * status gives its aspect (Fire III and Blizzard III, cast from the other element); else 1.
   */
  const usualAspect = (spec: JobDef["actions"][number], what: "damage" | "cast"): number => {
    const needed = (spec.requires || []).filter((r) => !r.not).flatMap((r) => r.all || r.any || [r.status]);
    const own = needed.map((id) => def.statuses[statusIndex(id)].aspects?.[spec.aspect]?.[what]).find((d) => d?.length);
    if (own) {
      return own[own.length - 1];
    }
    const all = def.statuses.flatMap((s) => s.aspects?.[spec.aspect]?.[what] || []);
    return !needed.length && all.length ? Math.min(...all) : 1;
  };
  for (const spec of def.actions) {
    for (const g of spec.grant || []) {
      if (g.whenStacks !== undefined && !g.whenStatus) {
        fail(`${spec.id}: a grant by the stacks of a status names the status`);
      }
    }
  }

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
      // (or it puts on the boss what deals damage later: Wildfire)
      // (or deals potency the model gives another way: by a status, or by a gauge it takes)
      needsTarget: !!(
        spec.potency || spec.dot || spec.hits?.length || spec.grant?.some((g) => def.statuses[statusIndex(g.status)].detonate) ||
        spec.potencyBy || spec.cost?.some((c) => c.byAmount || c.growTo)
      ),
      requires: (spec.requires || []).map(requirement),
      cost: (spec.cost || []).map((c) => ({
        resource: resourceIndex(c.resource),
        amount: c.amount,
        freeWith: c.freeWith ? statusIndex(c.freeWith) : -1,
        bonus: c.bonus || 0,
        all: !!c.all,
        growHits: c.growHits || 0,
        growTo: c.growTo || 0,
        ...(c.byAmount ? { byAmount: c.byAmount } : {}),
        // (all of it: Despair; or, with what the other gauge holds, a share of it: Flare and the Umbral Hearts)
        ...(c.takesAll ? { takesAll: true } : {}),
        ...(c.leaves ? { leaves: { with: c.takesAll ? resourceIndex(c.leaves.with) : fail(`${spec.id}: a cost that leaves a share takes all`), share: c.leaves.share } } : {}),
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
      inCombat: !!spec.inCombat,
      ...(spec.cutsPet ? { cutsPet: { of: spec.cutsPet.of, status: spec.cutsPet.status ? statusIndex(spec.cutsPet.status) : -1 } } : {}),
      detonates: spec.detonates ? statusIndex(spec.detonates) : -1,
      dotStatus: spec.dot?.status ? statusIndex(spec.dot.status) : -1,
      dotShows: spec.dot?.shows ? statusIndex(spec.dot.shows) : -1,
      refresh: spec.refresh || [],
      ticks: (spec.ticks || []).map(statusIndex),
      ...(spec.potencyBy
        ? {
            potencyBy: {
              status: statusIndex(spec.potencyBy.status),
              potency: spec.potencyBy.potency,
              usual: spec.potencyBy.potency[Math.min(def.statuses[statusIndex(spec.potencyBy.status)].stacks || 1, spec.potencyBy.potency.length) - 1],
            },
          }
        : {}),
      ...(spec.aspect ? { aspect: { name: spec.aspect, usual: usualAspect(spec, "damage"), cast: usualAspect(spec, "cast") } } : {}),
      spec,
    };
  });
  // what only abilities need is woven right after the action that readied it
  ready.forEach((r, index) => {
    const users = actions.filter((a) => a.needsReady === index);
    r.weave = users.length > 0 && users.every((a) => !a.gcd);
  });
  for (const action of actions) {
    // (a pet, or hits that can be cut short: an Earthly Star's)
    if (action.cutsPet && !actions.some((a) => a.id === action.cutsPet.of && (a.pet || a.hits.some((h) => h.cut)))) {
      fail(`no pet of action ${action.cutsPet.of} for ${action.id} to cut short`);
    }
    action.comboStarter = actions.some((other) => other.comboFrom === action.comboAs);
    action.reduce = (action.spec.reduce || []).map((r) => ({
      cd: actions.find((a) => a.id === r.action)?.cd ?? fail(`no action ${r.action} to shorten the recast of`),
      seconds: r.seconds,
    }));
    for (const id of action.refresh) {
      if (!actions.some((a) => a.id === id && a.dotStatus >= 0)) {
        fail(`no damage over time on the target of action ${id} for ${action.id} to start over`);
      }
    }
    // damage over time the job keeps up by casting it again: what shows it on the target tells when
    if (action.dot?.kept && action.dotStatus < 0) {
      fail(`${action.id}: damage over time that is kept up needs its status`);
    }
    // one status shows it: the one granted, or the one only drawn
    if (action.dotStatus >= 0 && action.dotShows >= 0) {
      fail(`${action.id}: damage over time has a status or shows one, not both`);
    }
    // the damage over time it takes the place of must be the model's
    for (const id of action.dot?.instead || []) {
      if (!actions.some((a) => a.id === id && a.dot)) {
        fail(`no damage over time of action ${id} for ${action.id} to take the place of`);
      }
    }
  }
  for (const status of statuses) {
    // the game has no row for it, and so no icon: that of the action it is named after
    if (status.nameOf) {
      status.icon = actions.find((a) => a.id === status.nameOf)?.icon ?? iconOf(def.icons, "pve", status.name.en);
    }
    // the spells a status makes instant must be the model's
    for (const id of Array.isArray(status.swift) ? status.swift : []) {
      if (!actions.some((a) => a.id === id)) {
        fail(`no action ${id} for status "${status.id}" to make instant`);
      }
    }
    // and so must the actions a status hastes
    for (const id of status.hasteFor || []) {
      if (!actions.some((a) => a.id === id)) {
        fail(`no action ${id} for status "${status.id}" to haste`);
      }
    }
    status.tickReduce = (status.tick?.reduce || []).map((r) => ({
      cd: actions.find((a) => a.id === r.action)?.cd ?? fail(`no action ${r.action} to shorten the recast of`),
      seconds: r.seconds,
    }));
  }
  const order = (def.order || []).map((o) => ({ action: actions.find((a) => a.id === o.id)?.id ?? fail(`no action ${o.id} to take turns`), after: o.after }));
  if (def.burst && !order.length && !def.burst.after) {
    fail("a burst needs the action it starts after, or the turns it starts with");
  }
  const burst = def.burst
    ? {
        actions: def.burst.ids.map((id) => actions.find((a) => a.id === id)?.id ?? fail(`no action ${id} for the burst`)),
        within: def.burst.within,
        // (without one named, the first of the turns)
        anchor: def.burst.after ? actions.find((a) => a.id === def.burst.after)?.id ?? fail(`no action ${def.burst.after} to start the burst`) : order[0].action,
        // (an Astrologian's: Divination before the cards)
        inOrder: !!def.burst.inOrder,
      }
    : null;
  const onRecast = (def.onRecast || []).map((id) => {
    const action = actions.find((a) => a.id === id) ?? fail(`no action ${id} to use on its recast`);
    // (or one on the global cooldown only that has a cost: used as soon as what it costs is there, Afflatus Misery)
    return action.gcd && (action.cd >= 0 || action.cost.length > 0) ? action.id : fail(`${id} is not a weaponskill with a recast of its own or a cost`);
  });
  // the abilities that fill the gauge the job's spells live on (Lucid Dreaming and MP; a Sage's Druochole), in the job's order
  const refill = (def.refill === undefined ? [] : [def.refill].flat()).map((r) => ({
    action: actions.find((a) => a.id === r.id)?.id ?? fail(`no action ${r.id} to refill a gauge with`),
    resource: resourceIndex(r.resource),
    below: r.below,
  }));
  // the weaponskills or spells Fill casts in place of a filler between bursts (Afflatus Rapture)
  const feeders = (def.feeders || []).map((f) => ({
    action: actions.find((a) => a.id === f.id)?.id ?? fail(`no action ${f.id} to feed a gauge with`),
    keep: f.keep,
  }));
  // the forms of each button, in the model's order: each with the others
  const forms = new Map<number, RotationAction[]>();
  for (const action of actions) {
    const button = action.spec.button;
    if (button) {
      forms.set(action.id, actions.filter((other) => other !== action && other.spec.button === button));
    }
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
      inCombat: false,
      detonates: -1,
      dotStatus: -1,
      dotShows: -1,
      refresh: [],
      ticks: [],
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
    procs,
    order,
    burst,
    onRecast,
    refill,
    feeders,
    forms,
    potions,
  };
}
