import { IAttackCatalog, IAttackCatalogSummary } from "../../src/core/AttackCatalogs";
import { IBoss, IBossSearchEntry } from "../../src/core/Models";
import {
  PublishedRotation, PublishedRotationData, PublishRotationRequest, RotationGalleryPage,
} from "../../src/core/RotationGallery";

/*
 * The site's own API, as a signed-in account: the same endpoints the app saves catalogs and
 * boss templates and publishes rotations through, so the server checks and bounds what the script
 * sends as it does for anyone. tools/rotation-seed uses it too. The account's password is read
 * from the environment and sent to the site only.
 */

export class SiteError extends Error {
  constructor(
    message: string,
    public readonly status?: number,
    /** The server's code of what is wrong: with a catalog (AttackCatalogProblem), or with a published rotation (GalleryError). */
    public readonly problem?: string
  ) {
    super(message);
    this.name = "SiteError";
  }
}

/**
 * The site's address, without a trailing slash. https only, so the password and the token are
 * not sent in the clear; http is taken for this computer alone.
 */
export function siteOrigin(value: string): string {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new SiteError(`"${value}" is not an address of a site`);
  }
  const local = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  if (url.protocol !== "https:" && !(url.protocol === "http:" && local)) {
    throw new SiteError("The site's address must start with https://");
  }
  if (url.username || url.password) {
    throw new SiteError("The site's address must not hold a name or a password");
  }
  return url.origin;
}

const REQUEST_TIMEOUT_MS = 60_000;

export class SiteClient {
  private token: string | undefined;
  private readonly origin: string;
  private readonly fetch: typeof fetch;

  constructor(site: string, fetcher?: typeof fetch) {
    this.origin = siteOrigin(site);
    this.fetch = fetcher || ((input, init) => fetch(input, init));
  }

  async signIn(username: string, password: string): Promise<void> {
    const response = await this.send("POST", "/api/token/createToken", { username, password }, false);
    if (response.status === 401) {
      throw new SiteError("The site refused the account's name or password", 401);
    }
    const body = (await this.read(response)) as { token?: string };
    if (!body?.token) {
      throw new SiteError("The site gave no token");
    }
    this.token = body.token;
  }

  /** Every catalog of the account, of any boss of the game. */
  async myCatalogs(game: string): Promise<IAttackCatalogSummary[]> {
    const response = await this.send("GET", `/api/catalogs/mine/${encodeURIComponent(game)}`);
    return ((await this.read(response)) as IAttackCatalogSummary[]) || [];
  }

  /** Makes a catalog (no id) or changes the account's own (its id). */
  async saveCatalog(catalog: IAttackCatalog): Promise<IAttackCatalog> {
    const response = await this.send("POST", "/api/catalogs", catalog);
    return (await this.read(response)) as IAttackCatalog;
  }

  /** The boss templates of a boss the account may read: the public ones and its own. */
  async templates(game: string, ref: number): Promise<IBossSearchEntry[]> {
    const response = await this.send("GET", `/api/data/bosses/${ref}/${encodeURIComponent(game)}`);
    return ((await this.read(response)) as IBossSearchEntry[]) || [];
  }

  /** Makes a boss template (no id) or changes the data of the account's own (its id). */
  async saveTemplate(boss: IBoss): Promise<IBoss> {
    const response = await this.send("POST", "/api/data/saveBoss", boss);
    return (await this.read(response)) as IBoss;
  }

  /** Every published rotation of the account, those a moderator removed too. */
  async myPublishedRotations(): Promise<PublishedRotation[]> {
    const mine: PublishedRotation[] = [];
    for (let page = 0; ; page++) {
      const response = await this.send("GET", `/api/rotations/list?list=mine&page=${page}`);
      const body = (await this.read(response)) as RotationGalleryPage;
      // no list is not an empty one: taken for it, everything would be published a second time
      if (!Array.isArray(body?.items)) {
        throw new SiteError("The site gave no list of published rotations", response.status);
      }
      mine.push(...body.items);
      if (!body.items.length || mine.length >= body.total) {
        return mine;
      }
    }
  }

  /** A published rotation with the rotation itself. */
  async publishedRotation(id: string): Promise<PublishedRotationData> {
    const response = await this.send("GET", `/api/rotations/item/${encodeURIComponent(id)}`);
    const body = (await this.read(response)) as PublishedRotationData;
    if (typeof body?.data !== "string") {
      throw new SiteError("The site gave no rotation", response.status);
    }
    return body;
  }

  /** Publishes a rotation as a new one (no id) or in place of the account's own (its id). */
  async publishRotation(request: PublishRotationRequest): Promise<PublishedRotation> {
    const response = await this.send("POST", "/api/rotations/publish", request);
    return (await this.read(response)) as PublishedRotation;
  }

  private send(method: string, path: string, body?: unknown, signedIn = true): Promise<Response> {
    if (signedIn && !this.token) {
      throw new SiteError("Not signed in to the site");
    }
    const headers: Record<string, string> = { Accept: "application/json" };
    if (signedIn) {
      headers.Authorization = "Bearer " + this.token;
    }
    if (body !== undefined) {
      headers["Content-Type"] = "application/json";
    }
    return this.fetch(this.origin + path, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    }).catch((error) => {
      const cause = (error as { cause?: { code?: string; message?: string } })?.cause;
      const reason = cause?.code || cause?.message || (error instanceof Error ? error.message : String(error));
      throw new SiteError(`The site could not be reached: ${reason}`);
    });
  }

  private async read(response: Response): Promise<unknown> {
    const text = await response.text();
    let body: unknown;
    try {
      body = text ? JSON.parse(text) : undefined;
    } catch {
      body = undefined;
    }
    if (response.ok) {
      return body;
    }
    const refusal = body as { problem?: unknown; error?: unknown };
    // catalogs are refused with "problem", published rotations with "error"
    const problem = typeof refusal?.problem === "string" ? refusal.problem : refusal?.error;
    if (typeof problem === "string") {
      throw new SiteError(`The site did not take it: ${problem}`, response.status, problem);
    }
    if (response.status === 401) {
      throw new SiteError("The site no longer takes the token", 401);
    }
    if (response.status === 403) {
      throw new SiteError("It belongs to another account", 403);
    }
    throw new SiteError(`The site answered ${response.status}`, response.status);
  }
}
