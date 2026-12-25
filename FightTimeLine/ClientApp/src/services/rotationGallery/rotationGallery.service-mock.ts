import { Injectable } from "@angular/core";
import { defer, Observable } from "rxjs";
import { delay } from "rxjs/operators";
import type {
  PublishedRotation, PublishedRotationData, PublishRotationRequest, RotationGalleryPage, RotationGalleryQuery, RotationJobCount,
} from "../../core/RotationGallery";
import { IRotationGalleryService } from "./rotationGallery.service-interface";

/** Smaller than the server's 24, so that Load more is there to look at. */
const PAGE_SIZE = 6;
/** Published rotations of one account, as on the server. */
const MAX_ROTATIONS = 50;
/** The user of the mock sign-in. */
const MOCK_USER = "Dummy";

/** A published rotation of the mock, with its copy. */
interface KeptRotation {
  rotation: PublishedRotation;
  data: string;
}

/** An example made from one of the job's usual openers. */
interface Example {
  job: string;
  title: string;
  owner: string;
  /** Which of the job's openers. */
  opener?: number;
  /** Seconds of a loop filled in after the opener. */
  loop?: number;
  more?: Partial<PublishedRotation>;
}

/** Others' rotations and the mock user's own, one of them removed by a moderator. */
const EXAMPLES: readonly Example[] = [
  { job: "DRK", title: "Standard opener", owner: "Alice", loop: 120, more: { liked: true, description: "Holds both charges for the burst." } },
  { job: "SAM", title: "Meikyo first", owner: "Bob", more: { bookmarked: true, updatedSince: true } },
  { job: "WHM", title: "Two Afflatus before the burst", owner: "Carol" },
  // as an administrator sees another's rotation: it can be unpublished with a reason
  { job: "DRG", title: "A rotation a moderator may remove", owner: "Dave", more: { canRemove: true } },
  { job: "BRD", title: "3-6-9 with a late potion", owner: "Alice", opener: 2 },
  { job: "PLD", title: "My first published rotation", owner: MOCK_USER },
  { job: "BLM", title: "Leylines on the pull, and a title long enough to need a second line", owner: "Erin" },
  { job: "SGE", title: "Phlegma early", owner: "Frank" },
  { job: "WAR", title: "Copied without asking", owner: MOCK_USER, more: { removed: { reason: "The description had another player's name in it.", date: "2026-12-20T12:00:00+00:00" } } },
  { job: "MCH", title: "Queen at 90", owner: "Bob" },
  { job: "SMN", title: "Bahamut into Phoenix", owner: "Carol" },
];

/** What the server answers when it refuses. */
const refusal = (status: number, error?: string) => ({ status, ...(error ? { error: { error } } : {}) });

const newId = (): string => Array.from({ length: 32 }, () => Math.floor(Math.random() * 16).toString(16)).join("");

/**
 * The examples as they would have been published. The planner's code is loaded for it, when the
 * first of them is asked for: this file is loaded with every page.
 */
async function examples(): Promise<KeptRotation[]> {
  const [{ loadRotationJob }, { emptyRotation }, { fill }, { simulate }, { publishRotationRequest }] = await Promise.all([
    import("../../core/Rotation/jobs"),
    import("../../core/Rotation/model"),
    import("../../core/Rotation/optimize"),
    import("../../core/Rotation/simulate"),
    import("../../pages/rotation/rotationPublish"),
  ]);
  return Promise.all(EXAMPLES.map(async (example, index) => {
    const job = await loadRotationJob(example.job);
    const opener = job.def.openers[example.opener || 0] || job.def.openers[0];
    const steps = opener.steps.map((a) => ({ a }));
    let doc = { ...emptyRotation(job), prepull: opener.prepull.map((s) => ({ ...s })), steps, loopStart: steps.length };
    if (example.loop) {
      doc = fill(job, doc, { part: "loop", length: example.loop }).doc as typeof doc;
    }
    const { id: _id, data, ...told } = publishRotationRequest({ title: example.title, description: "" }, job, simulate(job, doc), doc, null);
    const mine = example.owner === MOCK_USER;
    return {
      data,
      rotation: {
        ...told,
        // the same after the page is loaded again, so a link to one keeps working
        id: "e".repeat(30) + String(index).padStart(2, "0"),
        owner: example.owner,
        likes: 60 - index * 5,
        liked: false,
        bookmarked: false,
        updatedSince: false,
        published: `2026-12-${String(index + 1).padStart(2, "0")}T10:00:00+00:00`,
        modified: `2026-12-${String(index + 10)}T18:30:00+00:00`,
        mine,
        canRemove: mine,
        removed: null,
        ...example.more,
      },
    };
  }));
}

/** The published rotations in development: kept until the page is loaded again. */
@Injectable()
export class RotationGalleryMockService implements IRotationGalleryService {
  private kept?: Promise<KeptRotation[]>;

  list(query: RotationGalleryQuery, page: number): Observable<RotationGalleryPage> {
    return this.answer((all) => {
      const text = query.q.toLowerCase();
      const found = all
        .map((k) => k.rotation)
        .filter((r) =>
          (query.list === "mine" ? r.mine : !r.removed && (query.list === "all" || r.bookmarked))
          && (!query.job || r.job === query.job)
          && (!text || r.title.toLowerCase().includes(text) || r.owner.toLowerCase().includes(text)))
        .sort((a, b) => (query.sort === "top" ? b.likes - a.likes : 0) || b.modified.localeCompare(a.modified));
      const items = found.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE).map((r) => ({ ...r }));
      return { items, total: found.length, page, pageSize: PAGE_SIZE };
    });
  }

  jobs(): Observable<RotationJobCount[]> {
    return this.answer((all) => {
      const counts = new Map<string, number>();
      for (const { rotation } of all.filter((k) => !k.rotation.removed)) {
        counts.set(rotation.job, (counts.get(rotation.job) || 0) + 1);
      }
      return [...counts].map(([job, count]) => ({ job, count }));
    });
  }

  get(id: string): Observable<PublishedRotationData> {
    return this.answer((all) => {
      const { rotation, data } = this.find(all, id);
      return { rotation: { ...rotation }, data };
    });
  }

  publish(request: PublishRotationRequest): Observable<PublishedRotation> {
    return this.answer((all) => {
      const { id, data, ...told } = request;
      const now = new Date().toISOString();
      let found = id ? this.find(all, id) : undefined;
      if (found && !found.rotation.mine) {
        throw refusal(403);
      }
      if (found?.rotation.removed) {
        throw refusal(409, "removed");
      }
      if (!found) {
        if (all.filter((k) => k.rotation.mine).length >= MAX_ROTATIONS) {
          throw refusal(409, "limit");
        }
        found = {
          data,
          rotation: {
            ...told, id: newId(), owner: MOCK_USER, likes: 0, liked: false, bookmarked: false, updatedSince: false,
            published: now, modified: now, mine: true, canRemove: true, removed: null,
          },
        };
        all.push(found);
      }
      Object.assign(found.rotation, told, { modified: now });
      found.data = data;
      return { ...found.rotation };
    });
  }

  unpublish(id: string, reason?: string): Observable<void> {
    return this.answer((all) => {
      const found = this.find(all, id);
      if (found.rotation.mine) {
        all.splice(all.indexOf(found), 1);
      } else if (!found.rotation.canRemove) {
        throw refusal(403);
      } else if (!reason?.trim()) {
        throw refusal(400, "reason");
      } else {
        found.rotation.removed = { reason: reason.trim(), date: new Date().toISOString() };
      }
    });
  }

  like(id: string, on: boolean): Observable<{ likes: number; liked: boolean }> {
    return this.answer((all) => {
      const { rotation } = this.find(all, id);
      if (rotation.mine) {
        throw refusal(400, "own");
      }
      if (rotation.liked !== on) {
        rotation.liked = on;
        rotation.likes += on ? 1 : -1;
      }
      return { likes: rotation.likes, liked: rotation.liked };
    });
  }

  bookmark(id: string, on: boolean): Observable<{ bookmarked: boolean }> {
    return this.answer((all) => {
      const { rotation } = this.find(all, id);
      rotation.bookmarked = on;
      rotation.updatedSince = false;
      return { bookmarked: on };
    });
  }

  seen(id: string): Observable<void> {
    return this.answer((all) => {
      this.find(all, id).rotation.updatedSince = false;
    });
  }

  complain(id: string, reason: string): Observable<void> {
    return this.answer((all) => {
      this.find(all, id);
      if (!reason.trim()) {
        throw refusal(400, "reason");
      }
    });
  }

  /** What `work` gives, a moment later; what it throws is the server's refusal. */
  private answer<T>(work: (all: KeptRotation[]) => T): Observable<T> {
    return defer(async () => work(await (this.kept ??= examples()))).pipe(delay(150));
  }

  /** The rotation with the id, or the server's 404. */
  private find(all: KeptRotation[], id: string): KeptRotation {
    const found = all.find((k) => k.rotation.id === (id || "").toLowerCase());
    if (!found) {
      throw refusal(404);
    }
    return found;
  }
}
