import { marker } from "@biesbjerg/ngx-translate-extract-marker";
import { DamageType, EffectInfo, IAbility, IAbilityStatus, IJob, SettingsEnum } from "../../core/Models";
import { SharedOverlapStrategy } from "../../core/Overlap";

/**
 * The help section "Mitigation reference": a table per job built from the ability
 * data the plan calculates with, so it cannot drift from the code. Its markdown file holds only
 * the introduction; these tables follow it.
 */
export const MITIGATION_REFERENCE_SECTION = "mitigation-reference";

/** The level the reference shows the abilities at, as the official job guides do. */
export const REFERENCE_LEVEL = 100;

/** Translates a key with its parameters, as TranslateService.instant does. */
export type Translate = (key: string, params?: Record<string, unknown>) => string;

const K = {
  guide: marker("help.reference.guide"),
  ability: marker("help.reference.col.ability"),
  level: marker("help.reference.col.level"),
  recast: marker("help.reference.col.recast"),
  effects: marker("help.reference.col.effects"),
  seconds: marker("help.reference.seconds"),
  charges: marker("help.reference.charges"),
  shares: marker("help.reference.shares"),
  followUp: marker("help.reference.followUp"),
  once: marker("help.reference.once"),
  lasts: marker("help.reference.lasts"),
  status: marker("help.reference.status"),
  after: marker("help.reference.after"),
  who: marker("help.reference.who"),
  source: marker("help.reference.source"),
  none: marker("help.reference.none"),
  endedByHand: marker("help.reference.note.endedByHand"),
};

const EFFECT_KEYS = {
  mitigation: marker("help.reference.effect.mitigation"),
  mitigationPhysical: marker("help.reference.effect.mitigationPhysical"),
  mitigationMagical: marker("help.reference.effect.mitigationMagical"),
  shield: marker("help.reference.effect.shield"),
  shieldFromHeal: marker("help.reference.effect.shieldFromHeal"),
  shieldFromPotency: marker("help.reference.effect.shieldFromPotency"),
  healingIncrease: marker("help.reference.effect.healingIncrease"),
  incomingHealingIncrease: marker("help.reference.effect.incomingHealingIncrease"),
  hpIncrease: marker("help.reference.effect.hpIncrease"),
  renewed: marker("help.reference.effect.renewed"),
};

const WHO_KEYS = {
  self: marker("help.reference.target.self"),
  target: marker("help.reference.target.target"),
  party: marker("help.reference.target.party"),
};

/**
 * Whether the reference lists an ability: learnt by the reference level and not lost by then.
 * tools/job-guide-check compares the same abilities with the job guides.
 */
export function shownAtReferenceLevel(a: IAbility): boolean {
  return !(a.levelAcquired > REFERENCE_LEVEL) && !(a.levelRemoved <= REFERENCE_LEVEL);
}

/** The official job guide of a job, in the help's language where the site has one. */
export function jobGuideUrl(job: IJob, lang: string): string {
  const site = { de: "de", fr: "fr", ja: "jp" }[lang] || "na";
  const slug = (job.fullNameTranslation?.en || job.fullName || job.name).toLowerCase().replace(/[^a-z]/g, "");
  return `https://${site}.finalfantasyxiv.com/jobguide/${slug}/`;
}

/** The markdown of the reference: a level-2 heading and a table for each job. */
export function buildMitigationReference(jobs: readonly IJob[], lang: string, t: Translate): string {
  return jobs.map((job) => jobReference(job, lang, t)).join("\n\n");
}

function jobReference(job: IJob, lang: string, t: Translate): string {
  const name = job.fullNameTranslation?.[lang] || job.fullName || job.name;
  const abilities = Object.values(job.abilities)
    // the calculation module is not loaded with the help for this check
    .filter(shownAtReferenceLevel)
    .sort((a, b) => (a.levelAcquired || 0) - (b.levelAcquired || 0) || a.name.localeCompare(b.name));
  const translated = (a: IAbility | string) => {
    const found = typeof a === "string" ? Object.values(job.abilities).find((x) => x.name === a) : a;
    return found?.translation?.[lang] || found?.name || (a as string);
  };
  const rows = abilities.map((a) =>
    row([
      (a.icon ? `![](${markdownUrl(a.icon)}) ` : "") + translated(a),
      String(a.levelAcquired || 1),
      recast(a, t, translated),
      effects(a, t, translated),
    ])
  );
  return [
    `## ${cell(name)}`,
    "",
    `[${t(K.guide)}](${jobGuideUrl(job, lang)})`,
    "",
    row([t(K.ability), t(K.level), t(K.recast), t(K.effects)]),
    row(["---", "---:", "---", "---"]),
    ...rows,
  ].join("\n");
}

function recast(a: IAbility, t: Translate, translated: (a: string) => string): string {
  const parts: string[] = [];
  if (a.charges) {
    parts.push(t(K.charges, { count: a.charges.count, seconds: a.charges.cooldown }));
  } else if (a.cooldown) {
    parts.push(t(K.seconds, { seconds: a.cooldown }));
  }
  if (a.overlapStrategy instanceof SharedOverlapStrategy) {
    const names = a.overlapStrategy.getDependencies().filter((n) => n !== a.name);
    if (names.length) {
      parts.push(t(K.shares, { names: names.map(translated).join(", ") }));
    }
  }
  return parts.join("; ") || t(K.none);
}

function effects(a: IAbility, t: Translate, translated: (a: string) => string): string {
  const hasTarget = !!a.settings?.some((s) => s?.name === SettingsEnum.Target);
  const parts = (a.statuses || []).map((s) => status(s, hasTarget, t)).filter((s) => !!s);
  const notes: string[] = [];
  if (a.followUp) {
    parts.push(t(K.followUp, { seconds: a.followUp.window, parent: translated(a.followUp.of) }));
    if (a.followUp.once) {
      notes.push(t(K.once, { parent: translated(a.followUp.of) }));
    }
  }
  (a.statuses || [])
    .flatMap((s) => s.effects || [])
    .map((e) => e.describe?.()?.noteKey)
    .filter((k, i, all) => !!k && all.indexOf(k) === i)
    .forEach((k) => notes.push(t(k)));
  if (a.settings?.some((s) => s?.name === SettingsEnum.EndsAfter)) {
    notes.push(t(K.endedByHand));
  }
  if (a.note) {
    notes.push(t(a.note));
  }
  if (a.source) {
    notes.push(`[${t(K.source)}](${a.source})`);
  }
  const text = parts.join("; ") || t(K.none);
  return notes.length ? `${text}. *${notes.join(" ")}*` : text;
}

/** "15% mitigation, self, for 8 s"; a status with no effect the plan counts: "lasts 20 s". */
function status(s: IAbilityStatus, hasTarget: boolean, t: Translate): string {
  const described = (s.effects || [])
    .map((e) => e.describe?.())
    .filter((d): d is EffectInfo => !!d && d.kind !== "delay")
    .map((d) => effect(d, s, hasTarget, t));
  const delay = s.delay ? " " + t(K.after, { seconds: s.delay }) : "";
  if (!s.duration && !described.length) {
    return "";
  }
  if (!described.length) {
    return t(K.lasts, { seconds: s.duration }) + delay;
  }
  return t(K.status, { effects: described.join(", "), seconds: s.duration }) + delay;
}

function effect(d: EffectInfo, s: IAbilityStatus, hasTarget: boolean, t: Translate): string {
  let key: string;
  switch (d.kind) {
    case "mitigation":
      key =
        d.damageType === DamageType.Physical
          ? EFFECT_KEYS.mitigationPhysical
          : d.damageType === DamageType.Magical
          ? EFFECT_KEYS.mitigationMagical
          : EFFECT_KEYS.mitigation;
      break;
    case "shieldFromHeal":
      // the shield is value% of the heal; a status with a potency heals that much
      key = s.potency ? EFFECT_KEYS.shieldFromPotency : EFFECT_KEYS.shieldFromHeal;
      break;
    default:
      key = EFFECT_KEYS[d.kind];
  }
  const plain = t(key, { value: d.value, potency: s.potency ? Math.round((s.potency * d.value) / 100) : undefined });
  // a shield put on again when a hit uses it up (Haima)
  const text = d.renewals ? t(EFFECT_KEYS.renewed, { effect: plain, count: d.renewals }) : plain;
  const who = d.target === "party" ? "party" : d.target === "solo" && hasTarget ? "target" : "self";
  return t(K.who, { effect: text, who: t(WHO_KEYS[who]) });
}

/**
 * A URL a markdown link can hold: a space or a parenthesis would end it, as in the icon folder
 * "Dark Knight". Already encoded parts, as "Living%20Dead", stay as they are.
 */
export function markdownUrl(url: string): string {
  return url.replace(/ /g, "%20").replace(/\(/g, "%28").replace(/\)/g, "%29");
}

/** A markdown table row; a | in a cell would end it. */
function row(cells: string[]): string {
  return "| " + cells.map(cell).join(" | ") + " |";
}

function cell(text: string): string {
  return String(text).replace(/\|/g, "\\|").replace(/\n/g, " ");
}
