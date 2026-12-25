import type { Observable } from "rxjs";
import type {
  PublishedRotation, PublishedRotationData, PublishRotationRequest, RotationGalleryPage, RotationGalleryQuery, RotationJobCount,
} from "../../core/RotationGallery";

/** The published rotations on the server. The rotation planner itself does not need it. */
export interface IRotationGalleryService {
  /**
   * A page of the published rotations the query asks for, from page 0. Anyone lists all of them;
   * the bookmarked ones and the user's own fail with 401 for nobody signed in.
   */
  list(query: RotationGalleryQuery, page: number): Observable<RotationGalleryPage>;
  /** The jobs that have published rotations, and how many. */
  jobs(): Observable<RotationJobCount[]>;
  /** A published rotation with the rotation itself. 404 when it is gone, or removed and not the user's. */
  get(id: string): Observable<PublishedRotationData>;
  /**
   * Publishes a rotation, or puts it in place of the user's published one the request names, which
   * keeps its link, likes and bookmarks. Why it failed: `publishRotationFailureOf` in core/RotationGallery.
   */
  publish(request: PublishRotationRequest): Observable<PublishedRotation>;
  /**
   * The owner deletes the published copy. An administrator marks another's as removed, with the
   * reason, which its owner sees.
   */
  unpublish(id: string, reason?: string): Observable<void>;
  /** The user signed in likes the published rotation, or no longer does; not their own. */
  like(id: string, on: boolean): Observable<{ likes: number; liked: boolean }>;
  /** The user signed in bookmarks the published rotation, or no longer does. */
  bookmark(id: string, on: boolean): Observable<{ bookmarked: boolean }>;
  /** The user signed in opened a rotation they bookmarked: it is no longer updated since. */
  seen(id: string): Observable<void>;
  /**
   * Reports the published rotation to the moderators ("complaint" in the code: a report is
   * FFLogs'). Anyone may. Fails with 429 for too many, 503 when the site takes no feedback.
   */
  complain(id: string, reason: string): Observable<void>;
}
