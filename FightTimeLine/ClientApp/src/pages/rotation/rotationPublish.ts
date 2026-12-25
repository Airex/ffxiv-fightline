import {
  formatPreview, isPreviewIcon, PREVIEW_ICONS, PREVIEW_LIMITS, publishedRotationCopy, PublishRotationRequest, RotationPreview,
} from "../../core/RotationGallery";
import { gcdTime } from "../../core/Rotation/formulas";
import type { RotationDoc, RotationJob } from "../../core/Rotation/model";
import type { SimResult } from "../../core/Rotation/simulate";
import { defaultGcds, openerChart } from "./image/openerChart";

/*
 * What a rotation is published with, worked out here in the browser: the row of icons and the
 * numbers the page of published rotations shows, as the planner itself has them.
 */

/** The most GCDs a preview has: an opener is shorter, and a rotation without a loop is cut. */
const PREVIEW_GCDS = 24;
/** The level the planner's jobs are at. */
const LEVEL = 100;

/** The path of an icon as a preview has it, or null for one that is not in the folder of icons. */
function iconPath(icon: string): string | null {
  const path = icon.startsWith(PREVIEW_ICONS) ? icon.slice(PREVIEW_ICONS.length) : "";
  return isPreviewIcon(path) ? path : null;
}

/** The start of the rotation as it is played, as its opener image has it: what is used, in order. */
export function rotationPreview(job: RotationJob, result: SimResult, doc: RotationDoc): RotationPreview {
  const chart = openerChart(job, result, doc, { gcds: Math.min(defaultGcds(job, result, doc), PREVIEW_GCDS), names: false, buffs: new Set() });
  const drawn = [...chart.steps]
    .sort((a, b) => a.x - b.x)
    .map((step) => ({ step, placed: result.placed[step.index], icon: iconPath(step.icon) }))
    .filter((s) => !!s.icon);
  return {
    before: drawn
      .filter((s) => s.step.kind === "prepull")
      .slice(0, PREVIEW_LIMITS.before)
      .map((s) => ({
        icon: s.icon,
        at: Math.min(0, Math.max(PREVIEW_LIMITS.earliest, Math.round(s.placed.at * 100) / 100)),
        gcd: s.placed.action.gcd,
      })),
    steps: drawn
      .filter((s) => s.step.kind !== "prepull")
      .slice(0, PREVIEW_LIMITS.steps)
      .map((s) => ({ icon: s.icon, gcd: s.step.kind === "gcd" })),
  };
}

/** The numbers of a rotation as its owner set it: the potency a second is the planner's own. */
export function rotationFacts(
  job: RotationJob, result: SimResult, doc: RotationDoc
): Pick<PublishRotationRequest, "pps" | "gcd" | "opener" | "loop" | "buffs"> {
  return {
    pps: result.total.pps,
    gcd: Math.round(gcdTime(2.5, doc.settings.stats.speed, job.def.haste || 0) * 100),
    opener: Math.round(result.loop ? result.opener.to : result.end),
    loop: result.loop ? Math.round(result.loop.period) : 0,
    buffs: doc.settings.party.some((b) => !b.off),
  };
}

/** What the user types in the Publish dialog. */
export interface PublishRotationForm {
  title: string;
  description: string;
}

/** What Publish sends; `replace` is the published rotation to put this one in place of. */
export function publishRotationRequest(
  form: PublishRotationForm, job: RotationJob, result: SimResult, doc: RotationDoc, replace: string | null
): PublishRotationRequest {
  const title = form.title.trim();
  return {
    id: replace,
    title,
    description: form.description.trim() || null,
    job: job.job,
    level: LEVEL,
    data: JSON.stringify(publishedRotationCopy(doc, title)),
    preview: formatPreview(rotationPreview(job, result, doc)),
    ...rotationFacts(job, result, doc),
  };
}
