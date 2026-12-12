import { CatalogSource, withCatalogs } from "../../core/AttackCatalogs";
import { copiesOf, KnownAttack, knownAttacks } from "../../core/AttackLibrary";
import { AttackSequence, KnownSequence, knownSequences } from "../../core/AttackSequences";
import { IBossAbility } from "../../core/Models";

/** An attack of the palette: a known attack with its copies in the plan. */
export interface PaletteEntry {
  known: KnownAttack;
  /** The ids of its copies in the plan, in the order of the fight; none for an attack of a catalog. */
  ids: string[];
  /** The colour of each copy, in the order of `ids`: the menu shows the one they share. */
  colors: (string | undefined)[];
}

/**
 * What the palette offers: the plan's attacks, each once, then those of the picked catalogs it
 * lacks, and the sequences of the plan and of those catalogs.
 */
export interface Palette {
  plan: PaletteEntry[];
  catalog: PaletteEntry[];
  sequences: KnownSequence[];
}

/** A palette with nothing in it. */
export const emptyPalette = (): Palette => ({ plan: [], catalog: [], sequences: [] });

/**
 * The palette of a plan. Both lists are by name, and stay in that order while attacks are
 * stamped: by how many the plan has, an attack would jump up the list at each stamp.
 */
export function paletteOf(
  attacks: readonly { id: string; attack: IBossAbility }[],
  catalogs: readonly CatalogSource[],
  sequences: readonly AttackSequence[] = []
): Palette {
  const known = knownAttacks(attacks.map((a) => a.attack));
  const copies = copiesOf(attacks);
  const colorOf = new Map(attacks.map((a) => [a.id, a.attack.color || undefined] as const));
  const entry = (k: KnownAttack): PaletteEntry => {
    const ids = copies.get(k.key) || [];
    return { known: k, ids, colors: ids.map((id) => colorOf.get(id)) };
  };
  const byName = (a: PaletteEntry, b: PaletteEntry) =>
    a.known.name.localeCompare(b.known.name) || a.known.key.localeCompare(b.known.key);
  return {
    plan: known.map(entry).sort(byName),
    catalog: withCatalogs(known, catalogs)
      .filter((k) => !!k.catalog)
      .map(entry),
    sequences: knownSequences(sequences, catalogs),
  };
}

/** The attacks whose name contains what is typed. */
export function filterPalette(palette: Palette, query: string): Palette {
  const q = (query || "").trim().toLowerCase();
  if (!q) {
    return palette;
  }
  const fits = (e: PaletteEntry) => e.known.name.toLowerCase().includes(q);
  return {
    plan: palette.plan.filter(fits),
    catalog: palette.catalog.filter(fits),
    // a sequence is found by its name and by the names of its attacks
    sequences: palette.sequences.filter(
      (s) => s.name.toLowerCase().includes(q) || s.sequence.attacks.some((a) => (a.attack.name || "").toLowerCase().includes(q))
    ),
  };
}

/** The entry of the palette that is the attack of the key, wherever it is listed. */
export function entryOf(palette: Palette, key: string | null | undefined): PaletteEntry | undefined {
  return key ? [...palette.plan, ...palette.catalog].find((e) => e.known.key === key) : undefined;
}

/**
 * The keys of the attacks that share their name with another attack of the palette: a list
 * that shows names only has to say more of these, to tell them apart.
 */
export function sharedNames(palette: Palette): Set<string> {
  const byName = new Map<string, string[]>();
  [...palette.plan, ...palette.catalog].forEach((e) => {
    const name = e.known.name.toLowerCase();
    byName.set(name, [...(byName.get(name) || []), e.known.key]);
  });
  return new Set([...byName.values()].filter((keys) => keys.length > 1).flat());
}

/** How many attacks a list can hold before a search is worth its line. */
export const SEARCH_FROM = 9;
