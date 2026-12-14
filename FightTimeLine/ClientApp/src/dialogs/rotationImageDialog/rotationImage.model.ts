import { RotationDoc, RotationJob } from "../../core/Rotation/model";
import {
  DEFAULT_GCD_SIZE, DEFAULT_WEAVE_SIZE, GCD_SIZES, ImageBuff, iconSizes, WEAVE_SIZES,
} from "../../pages/rotation/image/openerChart";

/** Where this browser keeps the choices of the opener image: what differs from the defaults only. */
export const ROTATION_IMAGE_KEY = "rotationImage";

/** The choices of the opener image that are kept: not the title, nor the GCDs. */
export interface ImageChoices {
  /** Dark colours; light without. */
  dark: boolean;
  /** The names of the abilities are written. */
  names: boolean;
  /** The size of the GCDs' icons and of the oGCDs', in CSS pixels: an oGCD's is never larger. */
  gcdSize: number;
  weaveSize: number;
  /** The statuses switched away from their default, by job and status id. */
  buffs: Record<string, Record<string, boolean>>;
}

export const DEFAULT_CHOICES: ImageChoices = {
  dark: true, names: true, gcdSize: DEFAULT_GCD_SIZE, weaveSize: DEFAULT_WEAVE_SIZE, buffs: {},
};

/** A whole number within its bounds, or nothing. */
const sizeOr = (v: unknown, bounds: { min: number; max: number }, fallback: number): number =>
  typeof v === "number" && Number.isInteger(v) && v >= bounds.min && v <= bounds.max ? v : fallback;

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/** The choices kept in the browser; what is missing or not what it should be is the default. */
export function readChoices(raw: unknown): ImageChoices {
  if (!isObject(raw)) {
    return { ...DEFAULT_CHOICES, buffs: {} };
  }
  const buffs: Record<string, Record<string, boolean>> = {};
  if (isObject(raw.buffs)) {
    for (const [job, statuses] of Object.entries(raw.buffs)) {
      if (!isObject(statuses)) {
        continue;
      }
      const kept = Object.entries(statuses).filter(([, on]) => typeof on === "boolean");
      if (kept.length) {
        buffs[job] = Object.fromEntries(kept) as Record<string, boolean>;
      }
    }
  }
  const sizes = iconSizes(
    sizeOr(raw.gcdSize, GCD_SIZES, DEFAULT_CHOICES.gcdSize),
    sizeOr(raw.weaveSize, WEAVE_SIZES, DEFAULT_CHOICES.weaveSize)
  );
  return {
    dark: typeof raw.dark === "boolean" ? raw.dark : DEFAULT_CHOICES.dark,
    names: typeof raw.names === "boolean" ? raw.names : DEFAULT_CHOICES.names,
    gcdSize: sizes.gcd,
    weaveSize: sizes.weave,
    buffs,
  };
}

/** What is kept of the choices: only what differs from the defaults. */
export function choicesToKeep(choices: ImageChoices): Partial<ImageChoices> {
  const kept: Partial<ImageChoices> = {};
  if (choices.dark !== DEFAULT_CHOICES.dark) {
    kept.dark = choices.dark;
  }
  if (choices.names !== DEFAULT_CHOICES.names) {
    kept.names = choices.names;
  }
  if (choices.gcdSize !== DEFAULT_CHOICES.gcdSize) {
    kept.gcdSize = choices.gcdSize;
  }
  if (choices.weaveSize !== DEFAULT_CHOICES.weaveSize) {
    kept.weaveSize = choices.weaveSize;
  }
  const buffs = Object.fromEntries(Object.entries(choices.buffs).filter(([, statuses]) => Object.keys(statuses).length));
  if (Object.keys(buffs).length) {
    kept.buffs = buffs;
  }
  return kept;
}

/** Whether a status is drawn for a job: as switched, or by its default. */
export function buffOn(choices: ImageChoices, job: string, buff: ImageBuff): boolean {
  return choices.buffs[job]?.[buff.status.id] ?? buff.on;
}

/** The choices with a status switched; one switched back to its default is no longer kept. */
export function withBuff(choices: ImageChoices, job: string, buff: ImageBuff, on: boolean): ImageChoices {
  const statuses = { ...(choices.buffs[job] || {}) };
  if (on === buff.on) {
    delete statuses[buff.status.id];
  } else {
    statuses[buff.status.id] = on;
  }
  const buffs = { ...choices.buffs, [job]: statuses };
  if (!Object.keys(statuses).length) {
    delete buffs[job];
  }
  return { ...choices, buffs };
}

/**
 * The title an image starts with: the rotation's name, or the name of the job's opener it is when
 * it has none; empty when neither (the dialog then writes "Opener").
 */
export function defaultTitle(job: RotationJob, doc: RotationDoc): string {
  if (doc.name) {
    return doc.name;
  }
  const same = (job.def.openers || []).find(
    (o) =>
      o.steps.length === doc.steps.length &&
      o.steps.every((a, i) => doc.steps[i].a === a) &&
      o.prepull.length === doc.prepull.length &&
      o.prepull.every((p, i) => doc.prepull[i].a === p.a && doc.prepull[i].at === p.at)
  );
  return same?.name || "";
}

/** The name of the image's file: its title, or the job without one, cleaned as a rotation's file is. */
export function imageFileName(title: string, job: string): string {
  return `${(title || job).replace(/[^\p{L}\p{N} _-]+/gu, "").trim() || job}.${job}.png`;
}
