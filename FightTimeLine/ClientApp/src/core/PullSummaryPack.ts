import { startOffsetConst } from "./Utils";
import type { PullSummary } from "./ReportStats";

/*
 * A pull of the report statistics as the browser keeps it. In memory each cast of the party has the
 * names of its player, job and ability and a date of 12 digits: a long pull would take a sixth of
 * what the statistics may keep. Packed, each name is written once and a time is the seconds from the
 * pull. Only the cache of FFLogs-data.service knows this form.
 */

/** [name, job] of a player. */
type PackedPlayer = [string, string];

export interface PackedPullSummary {
  code: string;
  fight: number;
  name: string;
  kill: boolean;
  /** How long the pull lasted, in ms; left out when the summary does not say. */
  ms?: number;
  players: PackedPlayer[];
  /** Everyone the casts and the deaths name, each once: they are not looked for among the players. */
  who: PackedPlayer[];
  abilities: string[];
  /** [index in who, index in abilities, seconds from the pull]. */
  casts: [number, number, number][];
  /** The boss's casts: their names, and [index of the name, seconds from the pull]. */
  boss?: { names: string[]; casts: [number, number][] };
  /** The abilities that killed. */
  killers: string[];
  /** [index in who, seconds from the pull, index in killers or -1 when FFLogs does not say]. */
  deaths: [number, number, number][];
}

/** A list of values without repeats, and the place of each in it. */
function indexed<T>(keyOf: (value: T) => string): { list: T[]; indexOf: (value: T) => number } {
  const list: T[] = [];
  const places = new Map<string, number>();
  return {
    list,
    indexOf: (value) => {
      const key = keyOf(value);
      if (!places.has(key)) {
        places.set(key, list.length);
        list.push(value);
      }
      return places.get(key);
    },
  };
}

const toSeconds = (at: number) => (at - startOffsetConst) / 1000;

export function packPullSummary(summary: PullSummary): PackedPullSummary {
  const who = indexed<PackedPlayer>((p) => JSON.stringify(p));
  const abilities = indexed<string>((name) => name);
  const killers = indexed<string>((name) => name);
  return {
    code: summary.code,
    fight: summary.fight,
    name: summary.name,
    kill: summary.kill,
    ...(summary.durationMs !== undefined ? { ms: summary.durationMs } : {}),
    players: summary.players.map((p): PackedPlayer => [p.name, p.job]),
    who: who.list,
    abilities: abilities.list,
    casts: summary.casts.map((c) => [who.indexOf([c.player, c.job]), abilities.indexOf(c.ability), toSeconds(c.at)]),
    ...(summary.bossCasts
      ? {
          boss: {
            names: summary.bossCasts.names,
            casts: summary.bossCasts.casts.map(([name, ms]): [number, number] => [name, ms / 1000]),
          },
        }
      : {}),
    killers: killers.list,
    deaths: summary.deaths.map((d) => [
      who.indexOf([d.player, d.job]),
      toSeconds(d.at),
      d.ability !== undefined ? killers.indexOf(d.ability) : -1,
    ]),
  };
}

/** The value, when it is of the type a packed summary has there: what the browser kept may be broken. */
function checked<T>(value: T, type: "string" | "number" | "boolean"): T {
  if (typeof value !== type) {
    throw new Error("Not a packed pull summary");
  }
  return value;
}

// a part of a second is rounded: 1.001 * 1000 is a little less than 1001
const toMs = (seconds: number) => Math.round(checked(seconds, "number") * 1000);
const toPlayer = ([name, job]: PackedPlayer) => ({ name: checked(name, "string"), job: checked(job, "string") });

/** The summary as it was packed, every field and every order the same. Throws when it is not a packed summary. */
export function unpackPullSummary(packed: PackedPullSummary): PullSummary {
  const who = packed.who.map(toPlayer);
  return {
    code: checked(packed.code, "string"),
    fight: checked(packed.fight, "number"),
    name: checked(packed.name, "string"),
    players: packed.players.map(toPlayer),
    casts: packed.casts.map(([player, ability, seconds]) => ({
      player: who[player].name,
      job: who[player].job,
      ability: checked(packed.abilities[ability], "string"),
      at: startOffsetConst + toMs(seconds),
    })),
    ...(packed.boss
      ? {
          bossCasts: {
            names: packed.boss.names.map((name) => checked(name, "string")),
            casts: packed.boss.casts.map(([name, seconds]): [number, number] => {
              checked(packed.boss.names[name], "string");
              return [name, toMs(seconds)];
            }),
          },
        }
      : {}),
    kill: checked(packed.kill, "boolean"),
    // a summary that does not say its length has no such field, though its type always has
    ...((packed.ms !== undefined ? { durationMs: checked(packed.ms, "number") } : {}) as { durationMs: number }),
    deaths: packed.deaths.map(([player, seconds, killer]) => ({
      player: who[player].name,
      job: who[player].job,
      at: startOffsetConst + toMs(seconds),
      ...(killer !== -1 ? { ability: checked(packed.killers[killer], "string") } : {}),
    })),
  };
}
