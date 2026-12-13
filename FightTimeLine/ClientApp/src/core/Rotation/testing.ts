import { emptyRotation, RotationDoc, RotationJob } from "./model";

/** Action ids of Dark Knight by name, to keep the rotations of the specs readable. */
export const DRK = {
  hardSlash: 3617, syphon: 3623, souleater: 3632, bloodspiller: 7392, scarlet: 36928, comeuppance: 36929,
  torcleaver: 36930, disesteem: 36932, unmend: 3624, edge: 16470, delirium: 7390, livingShadow: 16472,
  shadowbringer: 25757, carve: 3643, saltedEarth: 3639, saltAndDarkness: 25755, tbn: 7393, rampart: 7531,
  reprisal: 7535, oblation: 25754,
};

/** A rotation of `job` with these steps and no loop. */
export function rotationOf(job: RotationJob, steps: number[], loopStart = steps.length): RotationDoc {
  return { ...emptyRotation(job), steps: steps.map((a) => ({ a })), loopStart };
}

/** The job's usual opener, from its data: the first, or the one at `index`. */
export function exampleOf(job: RotationJob, index = 0): RotationDoc {
  const example = job.def.openers[index];
  return { ...rotationOf(job, example.steps), prepull: example.prepull.map((s) => ({ ...s })) };
}
