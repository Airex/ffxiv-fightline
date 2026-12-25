import fixture from "../core/PullAlignment.fixture.json";
import { FFLOGS_JOBS } from "../core/FFLogsJobs";
import { IAbility } from "../core/Models";
import { FFXIVJobRegistryService } from "../services/jobregistry-ffxiv.service";

/*
 * A made-up long pull, to measure what the report statistics keep of one: eight players who use every
 * ability of 30 s recast or more whenever it is ready, and the boss's casts of a real kill.
 */

const kill = fixture.kills[1];

/** How long it lasts: 1043 s. */
export const LONG_PULL_SECONDS = kill.seconds;

/** The players: `type` is FFLogs' name of the job. */
export const longPullPlayers = ["Warrior", "Paladin", "WhiteMage", "Scholar", "Dragoon", "Ninja", "Bard", "BlackMage"].map(
  (type, i) => ({ name: `Player Number ${i + 1}`, type, job: FFLOGS_JOBS[type].jobName })
);

/** Every use of the party, by time; `player` is the index in longPullPlayers. */
export function longPullUses(): { player: number; ability: IAbility; seconds: number }[] {
  const registry = new FFXIVJobRegistryService();
  return longPullPlayers
    .flatMap(({ job }, player) =>
      Object.values(registry.getJob(job).abilities)
        .filter((ability) => ability.cooldown >= 30)
        .flatMap((ability) =>
          Array.from({ length: Math.ceil(LONG_PULL_SECONDS / ability.cooldown) }, (_, i) => ({
            player,
            ability,
            seconds: i * ability.cooldown,
          }))
        )
    )
    .sort((a, b) => a.seconds - b.seconds);
}

/** The boss's casts; `name` is the index in the fixture's names. */
export const longPullBossCasts = kill.attacks
  .filter(([, kind]) => kind === 0)
  .map(([name, , seconds]) => ({ name, seconds }));

export const longPullBossNames = fixture.names;
