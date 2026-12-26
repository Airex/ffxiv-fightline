import { gcdTime, speedForGcd } from "../../src/core/Rotation/formulas";
import { loadRotationJob, ROTATION_JOBS } from "../../src/core/Rotation/jobs";
import { emptyRotation, Opener, RotationDoc, RotationJob } from "../../src/core/Rotation/model";
import { simulate } from "../../src/core/Rotation/simulate";
import { cleanRotation } from "../../src/core/Rotation/storage";
import { parsePreview, PublishRotationRequest } from "../../src/core/RotationGallery";
import { publishRotationRequest } from "../../src/pages/rotation/rotationPublish";

/*
 * The openers the rotation planner offers, each as the rotation its Openers list loads and the
 * request its Publish dialog would send for it. All of it is the app's own code: what is
 * published is what a player who picks the opener and publishes it would publish.
 */

/** An opener ready to be published. */
export interface OpenerRotation {
  /** For a new published rotation: its `id` is null. */
  request: PublishRotationRequest;
  /** How many abilities it has before the pull, and from the pull on. */
  before: number;
  after: number;
  /** How many of them cannot be used as placed. */
  unusable: number;
  /** The page can read the row of icons it is shown with. */
  readable: boolean;
}

/** What an opener is called on the page: its own name, or one that tells it from the job's others. */
export function openerTitle(opener: Pick<Opener, "name">, index: number, count: number): string {
  return opener.name || (count > 1 ? `Opener ${index + 1}` : "Standard opener");
}

/** The rotation the planner has after the opener is picked in a new one (RotationComponent.loadExample). */
function rotationOf(job: RotationJob, opener: Opener): RotationDoc {
  const doc = emptyRotation(job);
  const haste = job.def.haste || 0;
  const stats = doc.settings.stats;
  const speed = opener.gcd && gcdTime(2.5, stats.speed, haste) !== opener.gcd ? speedForGcd(opener.gcd, haste) : null;
  return cleanRotation(
    {
      ...doc,
      prepull: opener.prepull.map((s) => ({ ...s })),
      steps: opener.steps.map((a) => ({ a })),
      loopStart: opener.steps.length,
      settings: speed === null ? doc.settings : { ...doc.settings, stats: { ...stats, speed } },
    },
    job
  );
}

/** Every opener of the jobs (of all of them when none is named), in the planner's order. */
export async function openerRotations(description: string, jobs: readonly string[] = []): Promise<OpenerRotation[]> {
  const items: OpenerRotation[] = [];
  for (const name of ROTATION_JOBS.filter((job) => !jobs.length || jobs.includes(job))) {
    const job = await loadRotationJob(name);
    const openers = job.def.openers || [];
    openers.forEach((opener, index) => {
      const doc = rotationOf(job, opener);
      const result = simulate(job, doc);
      const title = openerTitle(opener, index, openers.length);
      const request = publishRotationRequest({ title, description }, job, result, doc, null);
      items.push({
        request,
        before: doc.prepull.length,
        after: doc.steps.length,
        unusable: result.placed.filter((p) => !p.ok && !p.skipped).length,
        readable: !!parsePreview(request.preview),
      });
    });
  }
  return items;
}

/** Why a rotation is not to be published, or null. */
export function openerProblem(item: Pick<OpenerRotation, "unusable" | "readable">): string | null {
  if (item.unusable) {
    return `${item.unusable} of its abilities cannot be used as placed`;
  }
  return item.readable ? null : "its row of icons cannot be read";
}
