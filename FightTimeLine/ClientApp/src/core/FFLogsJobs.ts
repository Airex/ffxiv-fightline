/**
 * FFLogs' names of the jobs (an actor's type, "DarkKnight") with the app's job codes and the order
 * of their roles (tanks 0, healers 1, DPS 2). Shared by the plan import (`Parser`) and the rotation
 * planner's import, which must not load the plan's code.
 */
export const FFLOGS_JOBS: Readonly<Record<string, { jobName: string; order: number }>> = {
  Bard: { jobName: "BRD", order: 2 },
  WhiteMage: { jobName: "WHM", order: 1 },
  Summoner: { jobName: "SMN", order: 2 },
  Ninja: { jobName: "NIN", order: 2 },
  Dragoon: { jobName: "DRG", order: 2 },
  Scholar: { jobName: "SCH", order: 1 },
  Sage: { jobName: "SGE", order: 1 },
  Warrior: { jobName: "WAR", order: 0 },
  DarkKnight: { jobName: "DRK", order: 0 },
  Machinist: { jobName: "MCH", order: 2 },
  Paladin: { jobName: "PLD", order: 0 },
  Astrologian: { jobName: "AST", order: 1 },
  Samurai: { jobName: "SAM", order: 2 },
  Monk: { jobName: "MNK", order: 2 },
  Reaper: { jobName: "RPR", order: 2 },
  BlackMage: { jobName: "BLM", order: 2 },
  RedMage: { jobName: "RDM", order: 2 },
  Gunbreaker: { jobName: "GNB", order: 0 },
  Dancer: { jobName: "DNC", order: 2 },
  Viper: { jobName: "VPR", order: 2 },
  Pictomancer: { jobName: "PCT", order: 2 },
};

/** The app's code of an FFLogs job name, or null for one the app does not know (a Blue Mage, an NPC). */
export function jobOfFFLogsType(type: string): { jobName: string; order: number } | null {
  return Object.prototype.hasOwnProperty.call(FFLOGS_JOBS, type) ? FFLOGS_JOBS[type] : null;
}
