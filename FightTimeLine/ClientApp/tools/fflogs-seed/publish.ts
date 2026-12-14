import { IAttackCatalog, IAttackCatalogSummary } from "../../src/core/AttackCatalogs";
import { IBoss, IBossSearchEntry } from "../../src/core/Models";
import { BossSeed } from "./seed";

/*
 * Putting a boss's file on a site: an attack catalog and a boss template of the account signed
 * in. A second run changes the same two, found by their name, and makes no copies.
 */

/** The names the server takes: AttackCatalogEntity.MaxNameLength. */
export const MAX_NAME_LENGTH = 100;

export const DEFAULT_CATALOG_NAME = "{boss} (FFLogs kills)";
export const DEFAULT_TEMPLATE_NAME = "{boss} (FFLogs kill)";

/** The name from its pattern: {boss} and {zone} are filled in. Cut to what the server takes. */
export function nameFrom(pattern: string, seed: Pick<BossSeed, "boss" | "zone">): string {
  return pattern
    .replace(/\{boss\}/g, seed.boss)
    .replace(/\{zone\}/g, seed.zone?.name || "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, MAX_NAME_LENGTH)
    .trim();
}

const same = (a: string | undefined, b: string | undefined): boolean =>
  (a || "").trim().toLowerCase() === (b || "").trim().toLowerCase();

/** What publishing needs of the site: the real one, or a stand-in in a spec. */
export interface SeedSite {
  saveCatalog(catalog: IAttackCatalog): Promise<IAttackCatalog>;
  templates(game: string, ref: number): Promise<IBossSearchEntry[]>;
  saveTemplate(boss: IBoss): Promise<IBoss>;
}

export interface PublishOptions {
  /** The account signed in: its own templates are found by it. */
  user: string;
  catalogName: string;
  templateName: string;
  isPrivate: boolean;
  catalogs: boolean;
  templates: boolean;
  /** Says what would be made or changed, and saves nothing. */
  dryRun: boolean;
}

export type Outcome = "made" | "changed" | "none";

export interface PublishResult {
  catalog: Outcome;
  template: Outcome;
}

/**
 * Saves the boss's catalog and boss template as the account's own.
 * @param mine the account's catalogs, read once for the run; one made here is added to it
 */
export async function publishSeed(
  site: SeedSite,
  seed: BossSeed,
  mine: IAttackCatalogSummary[],
  options: PublishOptions
): Promise<PublishResult> {
  const result: PublishResult = { catalog: "none", template: "none" };

  if (options.catalogs && seed.catalog.attacks.length) {
    const name = nameFrom(options.catalogName, seed);
    const own = mine.find((c) => c.ref === seed.ref && same(c.game, seed.game) && same(c.name, name));
    if (!options.dryRun) {
      const saved = await site.saveCatalog({
        ...(own ? { id: own.id } : {}),
        name,
        isPrivate: options.isPrivate,
        game: seed.game,
        ref: seed.ref,
        attacks: seed.catalog.attacks,
      });
      if (!own && saved?.id) {
        mine.push({
          id: saved.id,
          name,
          owner: options.user,
          isPrivate: options.isPrivate,
          game: seed.game,
          ref: seed.ref,
          attackCount: seed.catalog.attacks.length,
          mine: true,
          canRemove: true,
        });
      }
    }
    result.catalog = own ? "changed" : "made";
  }

  if (options.templates && seed.template.data.attacks.length) {
    const name = nameFrom(options.templateName, seed);
    const listed = await site.templates(seed.game, seed.ref);
    const own = listed.find((t) => same(t.owner, options.user) && same(t.name, name));
    if (!options.dryRun) {
      await site.saveTemplate({
        id: own ? own.id : null,
        name,
        // the server takes the owner from whoever is signed in, never from here
        userName: options.user,
        isPrivate: options.isPrivate,
        ref: seed.ref,
        game: seed.game,
        data: JSON.stringify(seed.template.data),
      });
    }
    result.template = own ? "changed" : "made";
  }

  return result;
}
