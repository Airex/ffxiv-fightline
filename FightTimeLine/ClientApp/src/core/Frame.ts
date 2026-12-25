import { DataItem } from "ngx-vis";
import { AbilityUsageMap } from "./Maps/AbilityUsageMap";
import { AbilityType, DamageType, SettingsEnum } from "./Models";
import { BossAttackMap } from "./Maps";
import { IdGenerator } from "./Generators";
import { Holders } from "./Holders";
import { IColorsSettings } from "src/services/SettingsService";
import { buildEffects, calculateOffset } from "./Durations/functions";
import { StatusPart } from "./Durations/types";
import { Utils } from "./Utils";

type FrameData = { percentage: number; color: string; extraStyle?: string };

const forShieldCheckFilter =
  (um: AbilityUsageMap, fp: StatusPart) => (ba: BossAttackMap) =>
    ba.start >= new Date(um.startAsNumber + fp.start * 1000) &&
    ba.start <= new Date(um.startAsNumber + (fp.start + fp.length) * 1000) &&
    (!ba.fromFFLogs || ba.attack.fflogsAttackSource === "damage") &&
    ((ba.attack.rawDamage || 0) > 0 || ba.attack.type !== DamageType.None);

function shieldBreakOnFirstAbilityAt(
  holders: Holders,
  usageMap: AbilityUsageMap,
  frames: StatusPart[],
  resetAt: number | undefined
): number | undefined {
  const shieldParts = frames.filter(isShield);

  if (shieldParts.length === 0) {
    return undefined;
  }
  const firstAttack = shieldParts
    .map((it) => {
      return holders.bossAttacks
        .filter(forShieldCheckFilter(usageMap, it))
        .filter((ba) => resetAt === undefined || ba.startAsNumber < resetAt)
        .sort((a, b) => a.startAsNumber - b.startAsNumber)[0];
    })
    .sort((a, b) => a.startAsNumber - b.startAsNumber)[0];

  return (
    (firstAttack?.startAsNumber - usageMap.startAsNumber) / 1000 || undefined
  );
}

/** What is drawn inside the bars, as the view and the page say. */
export interface FrameOptions {
  statusesAsRows: boolean;
  colorfulDurations: boolean;
  /** View → Mark uses ended by hand: a line where the effect of such a use ends. */
  endMark: boolean;
  /** Uses can be moved here: the end of an effect the player can end by hand can be dragged. */
  endHandle: boolean;
}

export function visibleFrameTemplate(
  idgen: IdGenerator,
  holders: Holders,
  colorSettings: IColorsSettings,
  { statusesAsRows, colorfulDurations, endMark, endHandle }: FrameOptions,
  item: DataItem
): string {
  if (item == null) {
    return "";
  }
  if (!idgen.isAbilityUsage(item.id)) {
    return "";
  }

  const map = holders.abilities.get(item.group);
  if (!map) {
    return "";
  }
  const usageMap = holders.itemUsages.get(item.id as string);
  const ability = usageMap.ability.ability;

  // a checkpoint cuts the bar: what is drawn in it is as long as before, up to there
  const resetAt = usageMap.resetAt;
  const left = resetAt === undefined ? Infinity : (resetAt - usageMap.startAsNumber) / 1000;
  const total = Math.min(ability.cooldown, left);

  const offset = Math.min(calculateOffset(ability) || 0, left);
  const offsetPercentage = (offset / total) * 100;

  const hasNote = usageMap.hasNote;

  let frames = buildEffects(holders, usageMap, offset).map((f) =>
    f.start + f.length > left ? { ...f, length: left - f.start } : f
  );

  let shieldBreakAt = shieldBreakOnFirstAbilityAt(holders, usageMap, frames, resetAt);

  let framesData = splitIntoPartAndColorize(
    total,
    frames,
    shieldBreakAt,
    colorSettings,
    statusesAsRows,
    colorfulDurations
  );

  return createItemUsageFrame(
    offsetPercentage,
    framesData,
    hasNote,
    statusesAsRows,
    endParts(usageMap, offset, total, left, endMark, endHandle)
  );
}

/**
 * The mark where a use is ended by hand, and the handle at the end of the effect to end it
 * elsewhere. Neither is there when a checkpoint ends the use first (`left`).
 */
function endParts(
  use: AbilityUsageMap,
  offset: number,
  total: number,
  left: number,
  endMark: boolean,
  endHandle: boolean
): string {
  const endsAt = offset + use.calculatedDuration;
  if (!use.getSetting(SettingsEnum.EndsAfter) || endsAt > left) {
    return "";
  }
  const position = `style="left:${(endsAt / total) * 100}%"`;
  const mark = endMark && use.endsAfter !== undefined ? `<div class="use-end-mark" ${position}></div>` : "";
  const handle = endHandle ? `<div class="use-end-handle" data-use="${Utils.escapeHtml(use.id)}" ${position}></div>` : "";
  return mark + handle;
}

function splitIntoPartAndColorize(
  total: number,
  parts: StatusPart[],
  shieldBreakAt: number | undefined,
  colorSettings: IColorsSettings,
  statusesAsRows: boolean,
  colorfulDurations: boolean
): FrameData[][] {
  let acc = 0;
  const result: FrameData[][] = [];
  const sorted = parts.sort((a, b) => a.start - b.start);
  for (let i = 0; i < sorted.length; i++) {
    const part = sorted[i];
    const duration = part.length - acc;
    const brightnessValue = 1 - 0.1 * (sorted.length - i - 1);
    const brightness = statusesAsRows
      ? ""
      : `filter: brightness(${brightnessValue});`;
    const percentage = statusesAsRows
      ? (part.length / total) * 100
      : (duration / total) * 100;

    if (
      (part.type === AbilityType.SelfShield ||
        part.type === AbilityType.PartyShield) &&
      shieldBreakAt
    ) {
      result.push([
        {
          percentage: statusesAsRows
            ? (shieldBreakAt / total) * 100
            : (Math.max(0, shieldBreakAt - acc) / total) * 100,
          color: colorfulDurations
            ? colorSettings[AbilityType[part.type]] || ""
            : "",
          extraStyle: brightness,
        },
        {
          percentage: statusesAsRows
            ? ((part.length - shieldBreakAt) / total) * 100
            : (Math.min(part.length - shieldBreakAt, part.length - acc) /
                total) *
              100,
          color: colorfulDurations
            ? colorSettings[AbilityType[part.type]] || ""
            : "",
          extraStyle:
            brightness +
            "background-image: linear-gradient(90deg, black 50%, transparent 50%), linear-gradient(black 50%, transparent 50%);background-size: 2px 2px;",
        },
      ]);
    } else {
      result.push([
        {
          percentage: percentage,
          color: colorfulDurations
            ? colorSettings[AbilityType[part.type]] || ""
            : "",
          extraStyle: brightness + "",
        },
      ]);
    }
    acc += duration;
  }
  return result;
}

function createItemUsageFrame(
  offsetPercentage: number,
  items: FrameData[][],
  hasNote: boolean,
  statusesAsRows: boolean,
  ends: string
): string {
  const noteAttribute = hasNote ? "note" : "";
  const wrapperClass = statusesAsRows
    ? "progress-wrapper-fl rows"
    : "progress-wrapper-fl";

  const partFn = (it: FrameData[]) => {
    const totalPercentage = it.reduce((acc, it) => (acc += it.percentage), 0);
    const parts = it.reduce(
      (acc, it) =>
        (acc += `<div class="progress-fl" style="width:${
          (it.percentage / totalPercentage) * 100
        }%;background-color:${it.color};${it.extraStyle}"></div>`),
      ""
    );
    return `<div class="progress-fl" style="width:${totalPercentage}%;">${parts}</div>`;
  };

  const parts = items.reduce((acc, it) => (acc += partFn(it)), "");
  const offsetPart =
    offsetPercentage > 0
      ? `<div class="progress-fl-offset" style = "width:${offsetPercentage}%"></div>`
      : "";
  return `
    <div class="progress-wrapper-fl ${noteAttribute}">
      ${offsetPart}
      <div class="${wrapperClass}">
        ${parts}
      </div>${ends}
    </div >
  `;
}

function isShield(part: StatusPart) {
  return (
    part.type === AbilityType.SelfShield ||
    part.type === AbilityType.PartyShield
  );
}
