import { canonical } from "../../src/core/PlanVersionDiff";
import {
  PublishedRotation, PublishedRotationData, PublishRotationRequest, ROTATION_GALLERY_LIMITS,
} from "../../src/core/RotationGallery";
import { SiteError } from "../fflogs-seed/site";
import { openerProblem, OpenerRotation } from "./openers";

/*
 * Putting the openers on a site as published rotations of the account signed in. A second run
 * updates the same ones, found by their job and title, and only those that differ: an update
 * moves a rotation's date and tells everyone who bookmarked it that it changed.
 */

/** What publishing needs of the site: the real one, or a stand-in in a spec. */
export interface RotationSite {
  /** Every published rotation of the account, those a moderator removed too. */
  myPublishedRotations(): Promise<PublishedRotation[]>;
  publishedRotation(id: string): Promise<PublishedRotationData>;
  publishRotation(request: PublishRotationRequest): Promise<PublishedRotation>;
}

export interface PublishOptions {
  /** Says what would be made or changed, and publishes nothing. */
  dryRun: boolean;
  /** Told of each rotation as soon as it is done, so that a run that stops has said what it did. */
  report?: (result: PublishResult) => void;
}

export type Outcome = "made" | "changed" | "none" | "failed";

export interface PublishResult {
  job: string;
  title: string;
  outcome: Outcome;
  /** Why it failed. */
  reason?: string;
}

/** The account has no room for the new ones: nothing was published. */
export class NoRoomError extends Error {
  constructor(has: number, added: number) {
    super(
      `The account has ${has} published rotations and ${added} would be added, but ` +
        `${ROTATION_GALLERY_LIMITS.rotations} are the most it may have: nothing was published`
    );
    this.name = "NoRoomError";
  }
}

/** A rotation, and what it is published as: in place of one of the account's own, as a new one, or not at all. */
interface Place {
  request: PublishRotationRequest;
  own: PublishedRotation | null;
  problem: string | null;
}

function placeOf(item: OpenerRotation, mine: readonly PublishedRotation[]): Place {
  const { request } = item;
  // one a moderator removed cannot be updated: the site refuses it
  const own = mine.filter((r) => r.job === request.job && r.title === request.title && !r.removed);
  const twice = own.length > 1 ? `the account has ${own.length} published rotations of this job and title` : null;
  return { request, own: own[0] ?? null, problem: openerProblem(item) ?? twice };
}

/** Whether two texts of JSON hold the same; the server writes what it keeps anew. */
function sameJson(a: string, b: string): boolean {
  try {
    return canonical(JSON.parse(a)) === canonical(JSON.parse(b));
  } catch {
    return false;
  }
}

/** Whether publishing the rotation in place of `own` would change nothing. The copy is read only when the list shows no difference. */
async function unchanged(site: RotationSite, request: PublishRotationRequest, own: PublishedRotation): Promise<boolean> {
  const listed =
    (own.description || null) === request.description &&
    sameJson(own.preview, request.preview) &&
    Math.abs(own.pps - request.pps) < 1e-9 &&
    own.gcd === request.gcd &&
    own.opener === request.opener &&
    own.loop === request.loop &&
    own.buffs === request.buffs;
  return listed && sameJson((await site.publishedRotation(own.id)).data, request.data);
}

async function publishOne(site: RotationSite, { request, own, problem }: Place, dryRun: boolean): Promise<Pick<PublishResult, "outcome" | "reason">> {
  if (problem) {
    return { outcome: "failed", reason: problem };
  }
  if (own && (await unchanged(site, request, own))) {
    return { outcome: "none" };
  }
  if (!dryRun) {
    await site.publishRotation({ ...request, id: own ? own.id : null });
  }
  return { outcome: own ? "changed" : "made" };
}

/**
 * Publishes the rotations, and tells what became of each, in the order it was done. Throws when
 * the account's own rotations cannot be read, or when the new ones do not fit (NoRoomError).
 */
export async function publishRotations(
  site: RotationSite, items: readonly OpenerRotation[], options: PublishOptions
): Promise<PublishResult[]> {
  const mine = await site.myPublishedRotations();
  const places = items.map((item) => placeOf(item, mine));
  const added = places.filter((place) => !place.own && !place.problem).length;
  // those a moderator removed count too, as they do for the server
  if (added && mine.length + added > ROTATION_GALLERY_LIMITS.rotations) {
    throw new NoRoomError(mine.length, added);
  }

  const results: PublishResult[] = [];
  let stopped = false;
  // the last one first: the page lists the newest first among equals, so it leads with the first job
  for (const place of places.reverse()) {
    let done: Pick<PublishResult, "outcome" | "reason">;
    if (stopped) {
      done = { outcome: "failed", reason: "not tried" };
    } else {
      try {
        done = await publishOne(site, place, options.dryRun);
      } catch (error) {
        if (!(error instanceof SiteError)) {
          throw error;
        }
        done = { outcome: "failed", reason: error.message };
        // signed out, or the site is not reached: nothing later would be taken either
        stopped = error.status === 401 || error.status === undefined;
      }
    }
    const result = { job: place.request.job, title: place.request.title, ...done };
    results.push(result);
    options.report?.(result);
  }
  return results;
}
