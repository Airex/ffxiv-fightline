import { DataItem } from "vis-timeline";
import { MitigationsResult } from "../Defensives/types";
import { Holders } from "../Holders";
import { hpLeftPercent, isCloseCall } from "./CloseCalls";

/** What one player has left after the hits of one second. */
export interface HpBar {
  id: string;
  jobId: string;
  /** When the first of the hits lands. */
  start: Date;
  /** Max HP with the HP buffs. */
  maxHp: number;
  /** HP before the first hit: max HP, or what the hits before left when not healed. */
  startHp: number;
  /** The player is not healed before the first hit (its notHealed): it goes on from the bar before. */
  notHealed: boolean;
  /** The shields on the player before the hits. */
  shield: number;
  /** The damage after mitigation, of every hit of the second. */
  damage: number;
  /** HP and shields left after the hits; 0 or less is a death. */
  hpLeft: number;
  dies: boolean;
  /** The names of the attacks, in the order they hit. */
  attacks: string[];
  /** The ids of the attacks, in the order they hit: a click marks the first. */
  attackIds: string[];
}

/**
 * The bars of the plan, from the results of the whole plan (no new calculation): one for
 * each player an attack hits, with the hits of the same second summed into one.
 */
export function buildHpBars(holders: Holders, results: ReadonlyMap<string, MitigationsResult>): HpBar[] {
  const bars = new Map<string, HpBar>();
  const attacks = holders.bossAttacks.getAll().sort((a, b) => a.startAsNumber - b.startAsNumber);

  for (const attack of attacks) {
    const result = results.get(attack.id);
    if (!result) {
      continue;
    }
    const second = Math.floor(attack.startAsNumber / 1000);
    for (const m of result.mitigations) {
      if (m.maxHp === undefined || m.damage === undefined || m.hpLeft === undefined) {
        continue;
      }
      const dies = m.hpLeft <= 0;
      const id = `hpbar_${m.id}_${second}`;
      const bar = bars.get(id);
      if (!bar) {
        bars.set(id, {
          id,
          jobId: m.id,
          start: attack.start,
          maxHp: m.maxHp,
          startHp: m.startHp ?? m.maxHp,
          notHealed: !!m.notHealed,
          shield: m.absorb,
          damage: m.damage,
          hpLeft: m.hpLeft,
          dies,
          attacks: [attack.attack.name],
          attackIds: [attack.id],
        });
        continue;
      }
      // the shields are those before the first hit: what the next hits find is less
      bar.damage += m.damage;
      bar.hpLeft = bar.startHp + bar.shield - bar.damage;
      bar.dies = bar.dies || dies || bar.hpLeft <= 0;
      bar.attacks.push(attack.attack.name);
      bar.attackIds.push(attack.id);
    }
  }
  return Array.from(bars.values());
}

/** The parts of a bar as shares of max HP: HP left, and shield left from the left edge. */
export function hpBarParts(bar: HpBar): { hp: number; shield: number } {
  if (!(bar.maxHp > 0)) {
    return { hp: 0, shield: 0 };
  }
  const shieldLeft = Math.max(0, bar.shield - bar.damage);
  const hpAfter = bar.startHp - Math.max(0, bar.damage - bar.shield);
  return {
    hp: clamp(hpAfter / bar.maxHp),
    shield: clamp(shieldLeft / bar.maxHp),
  };
}

/** A number of HP in a few characters: 950, 4.5k, 45k, 1.2M. */
export function shortAmount(value: number): string {
  const v = Math.max(0, Math.round(value));
  if (v < 1000) {
    return String(v);
  }
  if (v < 1_000_000) {
    const k = v / 1000;
    return (k < 10 ? trim(k.toFixed(1)) : Math.round(k).toString()) + "k";
  }
  return trim((v / 1_000_000).toFixed(1)) + "M";
}

/**
 * The timeline item of a bar, on the row of its player. On a phone it is a dot: green when the
 * player lives, red when the hits kill. A bar not healed before is linked to the one before
 * by a chain mark.
 *
 * @param closeCallShare with View → Close calls on, the user's close-call setting as a share of
 *   max HP: a bar the player survives with less HP left gets an amber mark. 0 marks none.
 */
export function hpBarItem(bar: HpBar, playerName: string, phone: boolean, hint = "", closeCallShare = 0): DataItem {
  const parts = hpBarParts(bar);
  const link = bar.notHealed ? `<span class="hp-link" aria-hidden="true"></span>` : "";
  const close = !bar.dies && isCloseCall(bar.hpLeft, bar.maxHp, closeCallShare);
  const state = bar.dies ? " dead" : close ? " close" : "";
  const content = phone
    ? `<div class="hp-dot${state}"></div>`
    : `<div class="hp">${link}<div class="hp-num">${shortAmount(bar.damage)}</div>` +
      `<div class="hp-bar${state}">` +
      `<div class="hp-left" style="width:${percent(parts.hp)}"></div>` +
      `<div class="hp-shield" style="width:${percent(parts.shield)}"></div>` +
      `</div></div>`;
  return {
    id: bar.id,
    group: bar.jobId,
    start: bar.start,
    type: "box",
    className: bar.notHealed ? "hpBar notHealed" : "hpBar",
    content,
    title: hpBarTitle(bar, playerName, hint, close),
    selectable: false,
    editable: false,
  } as DataItem;
}

function hpBarTitle(bar: HpBar, playerName: string, hint: string, close = false): string {
  const left = Math.max(0, bar.hpLeft);
  const lines = [
    `<b>${escapeHtml(playerName)}</b> · ${bar.attacks.map(escapeHtml).join(", ")}`,
    `−${shortAmount(bar.damage)} → HP ${shortAmount(left)} / ${shortAmount(bar.maxHp)}`,
  ];
  if (bar.notHealed) {
    lines.push(`⛓ HP ${shortAmount(bar.startHp)} / ${shortAmount(bar.maxHp)}`);
  }
  if (bar.shield > 0) {
    lines.push(`🛡 ${shortAmount(bar.shield)} → ${shortAmount(Math.max(0, bar.shield - bar.damage))}`);
  }
  if (bar.dies) {
    lines.push(`☠ ${shortAmount(-bar.hpLeft)}`);
  }
  if (close) {
    lines.push(`⚠ ${hpLeftPercent(bar.hpLeft, bar.maxHp)}%`);
  }
  if (hint) {
    lines.push(`<i>${escapeHtml(hint)}</i>`);
  }
  return lines.join("<br>");
}

// the timeline shows titles as HTML, and attack names are typed by people
function escapeHtml(text: string): string {
  return String(text ?? "").replace(/[&<>"']/g, (c) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]
  );
}

function clamp(share: number): number {
  return Math.min(1, Math.max(0, Number.isFinite(share) ? share : 0));
}

function percent(share: number): string {
  return (share * 100).toFixed(1) + "%";
}

function trim(fixed: string): string {
  return fixed.endsWith(".0") ? fixed.slice(0, -2) : fixed;
}
