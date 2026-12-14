/**
 * The jobs the rotation planner knows, in its order: the keys of `LOADERS` in `jobs/index.ts`.
 * For pages that must not load the planner (the home page). `jobs.spec.ts` keeps the two equal:
 * a job added to the planner gets a line here too.
 */
export const ROTATION_JOB_NAMES: readonly string[] = ["PLD", "WAR", "DRK", "GNB", "WHM", "SCH", "AST", "SGE", "MNK", "DRG", "NIN", "SAM", "RPR", "VPR", "BRD", "MCH", "DNC", "BLM", "SMN", "RDM", "PCT"];
