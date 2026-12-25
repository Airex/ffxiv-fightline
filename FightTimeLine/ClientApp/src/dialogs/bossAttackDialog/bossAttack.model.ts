import { DamageType, IBossAbility, ISyncData, ISyncSetting, ISyncSettingGroup, isSetting, isSettingGroup, SyncOperation, Combined, Role } from "../../core/Models";
import { AttackHit, HitPattern, hitOf, isHitTag, sameHit, tagsForHit } from "../../core/HitPattern";
import { definitionOf } from "../../core/AttackLibrary";
import { CatalogSource } from "../../core/AttackCatalogs";
import type { PlanClock } from "../../core/Checkpoints";

/** What the boss attack dialog is opened with. */
export interface BossAttackDialogData {
  attack: IBossAbility;
  /**
   * The attack is not in the plan yet. Without it, an attack is new when it has no name; the
   * quick add box hands over an attack with a name that is still to be added.
   */
  isNew?: boolean;
  /**
   * The attack is of a catalog, not of a plan: it has no time, and the dialog shows none. With
   * no players and without sync, the dialog then asks only for what the attack is.
   */
  noTime?: boolean;
  /**
   * The attack stands for this many copies of it in the plan, which are all changed: the
   * dialog says so. It shows no time then (`noTime`), as each copy keeps its own.
   */
  copies?: number;
  /** The plan's boss attacks, for a new attack: its name offers them, and one fills in the rest. */
  planAttacks?: readonly IBossAbility[];
  /** The catalogs picked for the plan's boss, as far as they are read: offered after the plan's attacks. */
  catalogs?: readonly CatalogSource[];
  /** The tags to offer: the ones the plan uses. The three that decided who is hit are left out: Hits says it. */
  tags: string[];
  /** The plan's players, to pick who a targeted or stack attack hits. */
  players: HitPlayerOption[];
  /** The names of the plan's attacks, offered for the conditions of the FFLogs sync rule. */
  attackNames: string[];
  /** The phases of the plan, to link the attack to. */
  phases: PhaseOption[];
  /** How many attacks of the plan have the attack's name, the attack included: 0 for a new one. */
  sameName: number;
  /** Whether the FFLogs sync and phase tabs are shown. */
  sync: boolean;
  /** The time since the checkpoint before the typed one, shown beside it; undefined without one. */
  sinceCheckpoint?: PlanClock["since"];
}

/** What the dialog closes with: undefined when cancelled or when nothing changed. */
export interface BossAttackDialogResult {
  updateAllWithSameName: boolean;
  data: IBossAbility;
}

/** A player of the plan, as the dialog offers it to be hit. */
export interface HitPlayerOption {
  id: string;
  name: string;
  icon: string;
  role: Role;
}

export interface PhaseOption {
  id: string;
  start: string;
  end: string;
  comment?: string;
  color?: string;
  /** A phase the attack is linked to that the plan no longer has. */
  missing?: boolean;
}

export const DAMAGE_TYPES: readonly { value: DamageType; key: string; icon: string }[] = [
  { value: DamageType.Physical, key: "physical", icon: "aim" },
  { value: DamageType.Magical, key: "magical", icon: "fire" },
  { value: DamageType.None, key: "unaspected", icon: "minus-circle" },
];

// ---------------------------------------------------------------- times

const MAX_SECONDS = 29 * 60 + 59;

const pad = (n: number): string => (n < 10 ? "0" : "") + n;

/**
 * A time typed as mm:ss, m:ss or a number of seconds, as mm:ss; null when it is not one or is
 * past 29:59. With `signed`, a leading - or + is kept (- only: + is dropped).
 */
export const parseTime = (text: string | null | undefined, signed = false): string | null => {
  const value = (text ?? "").toString().trim();
  const m = /^([+-]?)(?:(\d{1,2}):(\d{1,2})|(\d{1,4}))$/.exec(value);
  if (!m || (m[1] && !signed)) {
    return null;
  }
  const seconds = m[4] !== undefined ? +m[4] : +m[2] * 60 + +m[3];
  if ((m[3] !== undefined && +m[3] > 59) || seconds > MAX_SECONDS) {
    return null;
  }
  const sign = m[1] === "-" && seconds > 0 ? "-" : "";
  return `${sign}${pad(Math.floor(seconds / 60))}:${pad(seconds % 60)}`;
};

// ---------------------------------------------------------------- the main form

export interface AttackForm {
  name: string;
  time: string;
  type: DamageType;
  tags: string[];
  source: string;
  rawDamage: number | null;
  untargetable: boolean;
  hitPattern: HitPattern;
  /** Players (job ids) and groups; kept while the pattern is raidwide, so switching back keeps them. */
  hitTargets: string[];
  color: string | null;
  description: string;
  syncDowntime: string | null;
  syncPreDowntime: string | null;
}

export const toForm = (attack: IBossAbility): AttackForm => ({
  name: attack.name || "",
  time: attack.offset || "",
  type: attack.type ?? DamageType.None,
  tags: (attack.tags || []).filter((t) => !isHitTag(t)),
  source: attack.source || "",
  rawDamage: typeof attack.rawDamage === "number" && attack.rawDamage > 0 ? attack.rawDamage : null,
  untargetable: !!attack.untargetable,
  hitPattern: hitOf(attack).pattern,
  hitTargets: hitOf(attack).targets,
  color: attack.color || null,
  description: attack.description || "",
  syncDowntime: attack.syncDowntime || null,
  syncPreDowntime: attack.syncPreDowntime || null,
});

/**
 * The form filled in from an attack the plan has: its name and all that makes it that attack.
 * The time stays, and so do the phases the form is linked to: they are this attack's own.
 */
export const filledFrom = (form: AttackForm, known: IBossAbility): AttackForm => ({
  ...toForm({ ...definitionOf(known), offset: form.time as IBossAbility["offset"] }),
  time: form.time,
  syncDowntime: form.syncDowntime,
  syncPreDowntime: form.syncPreDowntime,
});

export type FormProblem = "nameRequired" | "timeRequired" | "timeFormat";

export const formProblems = (form: AttackForm): { name?: FormProblem; time?: FormProblem } => ({
  ...(form.name.trim() ? {} : { name: "nameRequired" as const }),
  ...(!form.time.trim() ? { time: "timeRequired" as const } : parseTime(form.time) ? {} : { time: "timeFormat" as const }),
});

const orNull = (s: string): string | null => s.trim() || null;

/**
 * The attack the form describes. What the form does not edit (pinned, FFLogs data) is kept.
 * A field that is emptied is null, not missing: the plan merges the change into the attack, and
 * only null takes the old value away.
 */
export const fromForm = (form: AttackForm, original: IBossAbility, syncSettings: string | null | undefined): IBossAbility => {
  const hit = formHit(form);
  const result: IBossAbility = {
    ...original,
    name: form.name.trim(),
    offset: (parseTime(form.time) || form.time) as IBossAbility["offset"],
    type: form.type,
    ...hitFields(form, original, hit),
    source: orNull(form.source),
    description: orNull(form.description),
    rawDamage: typeof form.rawDamage === "number" && form.rawDamage > 0 ? Math.round(form.rawDamage) : null,
    untargetable: form.untargetable || null,
    color: form.color || null,
  };
  if (syncSettings !== undefined) {
    result.syncSettings = syncSettings;
    result.syncDowntime = form.syncDowntime || null;
    result.syncPreDowntime = form.syncPreDowntime || null;
  }
  return result;
};

/** The hit the form says; a raidwide picks nobody. */
export const formHit = (form: AttackForm): AttackHit => ({
  pattern: form.hitPattern,
  targets: form.hitPattern === "raidwide" ? [] : [...new Set(form.hitTargets)],
});

/**
 * The tags and hit of the attack. An attack saved before hit patterns whose hit is not
 * changed keeps following its tags, untouched, so Save does not change it; otherwise the
 * hit is stored, and the three tags that decided who is hit are set to match it for older
 * versions of the site.
 */
function hitFields(form: AttackForm, original: IBossAbility, hit: AttackHit): Partial<IBossAbility> {
  const typed = form.tags.map((t) => t.trim()).filter((t, i, all) => t && !isHitTag(t) && all.indexOf(t) === i);
  const keepTags = !original.hitPattern && sameHit(hit, hitOf(original));
  // the tags kept in their place, then the new ones
  const base = (original.tags || []).filter((t) => isHitTag(t) || typed.includes(t));
  const tags = [...base, ...typed.filter((t) => !base.includes(t))];
  if (keepTags) {
    return { tags };
  }
  return {
    tags: tagsForHit(tags, hit),
    hitPattern: hit.pattern,
    // null takes the players away: the plan merges the change into the attack
    hitTargets: hit.targets.length ? hit.targets : null,
  };
}

const comparable = (a: IBossAbility) => {
  const empty = (v: unknown) => v === null || v === undefined || v === "" || (Array.isArray(v) && v.length === 0);
  return Object.keys(a)
    .filter((k) => !empty(a[k]))
    .sort()
    .map((k) => [k, a[k]]);
};

/** Whether two attacks are the same once empty fields are left out. */
export const sameAttack = (a: IBossAbility, b: IBossAbility): boolean =>
  JSON.stringify(comparable(a)) === JSON.stringify(comparable(b));

// ---------------------------------------------------------------- the FFLogs sync rule

export type Comparer = "l" | "le" | "g" | "ge" | "e" | "ne";

export const COMPARERS: readonly { id: Comparer; symbol: string }[] = [
  { id: "l", symbol: "<" },
  { id: "le", symbol: "≤" },
  { id: "e", symbol: "=" },
  { id: "ne", symbol: "≠" },
  { id: "ge", symbol: "≥" },
  { id: "g", symbol: ">" },
];

const comparerSymbol = (id: string): string => COMPARERS.find((c) => c.id === id)?.symbol ?? "?";

export type ConditionType = "name" | "count" | "type" | "time" | "hp";
export const CONDITION_TYPES: readonly ConditionType[] = ["name", "count", "type", "time", "hp"];

export interface RuleCondition {
  kind: "condition";
  key: number;
  type: ConditionType;
  /** The old dialog asked for a label: kept as it was. */
  description: string;
  payload: Record<string, any>;
}

export interface RuleGroup {
  kind: "group";
  key: number;
  operation: SyncOperation;
  children: RuleNode[];
}

export type RuleNode = RuleCondition | RuleGroup;

export interface SyncRule {
  root: RuleGroup;
  /** How long after the matching event the attack lands, as [-]mm:ss. */
  offset: string;
}

let nextKey = 1;
const key = () => nextKey++;

/** The fields a condition of a type has, with the values a new one starts with. */
const DEFAULT_PAYLOADS: Record<ConditionType, () => Record<string, any>> = {
  name: () => ({ name: "" }),
  count: () => ({ name: "", count: 1, countComparer: "e" }),
  type: () => ({ entryType: "cast" }),
  time: () => ({ offset: "", offsetComparer: "ge" }),
  hp: () => ({ hp: 50, hpComparer: "l" }),
};

export const newCondition = (type: ConditionType = "name", name = ""): RuleCondition => {
  const payload = DEFAULT_PAYLOADS[type]();
  if ("name" in payload) {
    payload.name = name;
  }
  return { kind: "condition", key: key(), type, description: "", payload };
};

export const newGroup = (operation: SyncOperation = SyncOperation.And, children: RuleNode[] = []): RuleGroup => ({
  kind: "group",
  key: key(),
  operation,
  children,
});

/** Gives a condition another type: what both types have (the name of Name and Count) is kept. */
export const changeType = (condition: RuleCondition, type: ConditionType): void => {
  const payload = DEFAULT_PAYLOADS[type]();
  Object.keys(payload).forEach((k) => {
    const old = condition.payload[k];
    if (old !== undefined && old !== null && old !== "") {
      payload[k] = old;
    }
  });
  condition.type = type;
  condition.payload = payload;
};

const fromCombined = (data: Combined): RuleNode | null => {
  if (!data) {
    return null;
  }
  if (isSettingGroup(data)) {
    return newGroup(
      data.operation === SyncOperation.Or ? SyncOperation.Or : SyncOperation.And,
      (data.operands || []).map(fromCombined).filter(Boolean)
    );
  }
  if (isSetting(data)) {
    return {
      kind: "condition",
      key: key(),
      type: data.type as ConditionType,
      description: data.description || "",
      payload: { ...(data.payload || {}) },
    };
  }
  return null;
};

/** The rule saved in an attack, to edit; an empty rule when there is none or it cannot be read. */
export const toRule = (syncSettings: string | null | undefined): SyncRule => {
  let data: ISyncData | null = null;
  try {
    data = syncSettings ? JSON.parse(syncSettings) : null;
  } catch {
    data = null;
  }
  const node = data && fromCombined(data.condition);
  // the rule is a group at the top, so there is always somewhere to add a condition
  const root = !node ? newGroup() : node.kind === "group" ? node : newGroup(SyncOperation.And, [node]);
  return { root, offset: parseTime(data?.offset, true) || "00:00" };
};

/** Every condition of a rule, in order. */
export const conditionsOf = (node: RuleNode): RuleCondition[] =>
  node.kind === "condition" ? [node] : node.children.flatMap(conditionsOf);

export const removeNode = (group: RuleGroup, node: RuleNode): boolean => {
  const i = group.children.indexOf(node);
  if (i >= 0) {
    group.children.splice(i, 1);
    return true;
  }
  return group.children.some((c) => c.kind === "group" && removeNode(c, node));
};

/**
 * The rule without its empty groups. An empty AND matches every event, so a group left empty
 * would move the timeline at each one; null when nothing is left.
 */
export const pruned = (node: RuleNode): RuleNode | null => {
  if (node.kind === "condition") {
    return node;
  }
  const children = node.children.map(pruned).filter(Boolean);
  return children.length ? { ...node, children } : null;
};

const PAYLOAD_KEYS: Record<ConditionType, string[]> = {
  name: ["name"],
  count: ["name", "count", "countComparer"],
  type: ["entryType"],
  time: ["offset", "offsetComparer"],
  hp: ["hp", "hpComparer"],
};

const toCombined = (node: RuleNode): Combined => {
  if (node.kind === "group") {
    return { operation: node.operation, operands: node.children.map(toCombined) } as ISyncSettingGroup;
  }
  const keys = PAYLOAD_KEYS[node.type];
  const payload = keys ? Object.fromEntries(keys.map((k) => [k, node.payload[k]])) : { ...node.payload };
  if (typeof payload.name === "string") {
    payload.name = payload.name.trim();
  }
  if (node.type === "time") {
    payload.offset = parseTime(payload.offset) || payload.offset;
  }
  return { type: node.type, description: node.description, payload } as ISyncSetting;
};

/** The rule as the attack keeps it: null when it has no condition. */
export const toSyncSettings = (rule: SyncRule): string | null => {
  const root = pruned(rule.root);
  if (!root) {
    return null;
  }
  return JSON.stringify({ condition: toCombined(root), offset: parseTime(rule.offset, true) || "00:00" } as ISyncData);
};

export type ConditionProblem = "nameRequired" | "countRequired" | "comparerRequired" | "timeFormat" | "hpRange" | "unknownType";

const COMPARER_KEYS: Partial<Record<ConditionType, string>> = { count: "countComparer", time: "offsetComparer", hp: "hpComparer" };

/** Why a condition would never match an event; null when it can. */
export const conditionProblem = (c: RuleCondition): ConditionProblem | null => {
  if (!PAYLOAD_KEYS[c.type]) {
    return "unknownType";
  }
  const p = c.payload;
  if ((c.type === "name" || c.type === "count") && !(p.name || "").toString().trim()) {
    return "nameRequired";
  }
  const comparer = COMPARER_KEYS[c.type];
  // a condition without a comparer matches nothing (see BossAttackProcessors)
  if (comparer && !COMPARERS.some((x) => x.id === p[comparer])) {
    return "comparerRequired";
  }
  if (c.type === "count" && !(typeof p.count === "number" && p.count >= 0)) {
    return "countRequired";
  }
  if (c.type === "time" && !parseTime(p.offset)) {
    return "timeFormat";
  }
  if (c.type === "hp" && !(typeof p.hp === "number" && p.hp >= 0 && p.hp <= 100)) {
    return "hpRange";
  }
  return null;
};

export type RuleProblem = ConditionProblem | "offsetFormat";

/** What stops the rule from being saved: the conditions that cannot match, and an offset that is not a time. */
export const ruleProblems = (rule: SyncRule): RuleProblem[] => [
  ...conditionsOf(rule.root).map(conditionProblem).filter(Boolean),
  ...(parseTime(rule.offset, true) ? [] : ["offsetFormat" as const]),
];

/** Translates a key with its parameters. */
export type Translate = (key: string, params?: Record<string, unknown>) => string;

/** A condition in a line, such as `Count of "Akh Morn" = 2`. */
export const describeCondition = (c: RuleCondition, t: Translate): string => {
  const p = c.payload;
  const k = "dialog.bossAttack.sync.summary.";
  switch (c.type) {
    case "name":
      return t(k + "name", { name: p.name || "…" });
    case "count":
      return t(k + "count", { name: p.name || "…", cmp: comparerSymbol(p.countComparer), count: p.count ?? "…" });
    case "type":
      return t(k + "type", { type: t("dialog.bossAttack.sync.entryType." + (p.entryType || "cast")) });
    case "time":
      return t(k + "time", { cmp: comparerSymbol(p.offsetComparer), time: parseTime(p.offset) || p.offset || "…" });
    case "hp":
      return t(k + "hp", { cmp: comparerSymbol(p.hpComparer), hp: p.hp ?? "…" });
    default:
      return c.description || c.type;
  }
};

/** The rule in a line, with brackets around groups of more than one. */
export const describeRule = (node: RuleNode, t: Translate, top = true): string => {
  if (node.kind === "condition") {
    return describeCondition(node, t);
  }
  const parts = node.children.map((c) => describeRule(c, t, false)).filter(Boolean);
  const text = parts.join(" " + t("dialog.bossAttack.sync.op." + node.operation) + " ");
  return parts.length > 1 && !top ? "(" + text + ")" : text;
};

// ---------------------------------------------------------------- phases

/** The phases to offer, in time order; a linked phase the plan no longer has is listed as missing. */
export const phaseOptions = (phases: PhaseOption[], linked: (string | null | undefined)[]): PhaseOption[] => {
  const sorted = [...phases].sort((a, b) => a.start.localeCompare(b.start) || a.end.localeCompare(b.end));
  const missing = linked
    .filter((id, i, all) => id && all.indexOf(id) === i && !phases.some((p) => p.id === id))
    .map((id) => ({ id, start: "", end: "", missing: true }));
  return [...sorted, ...missing];
};
