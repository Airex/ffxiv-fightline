import { IAbility, IJob } from "../../core/Models";
import { FFXIVJobRegistryService } from "../../services/jobregistry-ffxiv.service";

// Consistency of the job data: mistakes here do not fail the build,
// they only make an ability or an effect silently disappear.
describe("FFXIV job data", () => {
  const jobs = new FFXIVJobRegistryService().getJobs();
  const abilitiesOf = (job: IJob) => Object.values(job.abilities);
  const all: [string, IAbility][] = jobs.flatMap((job) =>
    abilitiesOf(job).map((a) => [`${job.name} ${a.name}`, a] as [string, IAbility])
  );
  const job = (name: string) => jobs.find((j) => j.name === name);

  it("has every job", () => {
    expect(jobs.length).toBe(21);
  });

  it("gives every ability a type, without which no filter can show it", () => {
    const untyped = all.filter(([, a]) => !a.abilityType).map(([name]) => name);

    expect(untyped).toEqual([]);
  });

  it("spells the effects of every status as 'effects'", () => {
    const misspelled = all
      .filter(([, a]) =>
        (a.statuses || []).some((s) =>
          Object.keys(s).some((key) => key !== "effects" && key.toLowerCase() === "effects")
        )
      )
      .map(([name]) => name);

    expect(misspelled).toEqual([]);
  });

  it("gives a potency to every shield that is a share of a heal", () => {
    // without a potency on the effect, the status or the ability the shield is worth nothing
    const withoutPotency = all
      .filter(([, a]) =>
        (a.statuses || []).some((s) =>
          (s.effects || []).some(
            (e: any) =>
              e.constructor.name === "ShieldFromHealEffect" &&
              !e.potency &&
              !s.potency &&
              !a.potency
          )
        )
      )
      .map(([name]) => name);

    expect(withoutPotency).toEqual([]);
  });

  it("refers to abilities that exist in 'affects' and 'affectedBy'", () => {
    const broken: string[] = [];
    jobs.forEach((j) => {
      const names = new Set(abilitiesOf(j).map((a) => a.name));
      abilitiesOf(j).forEach((a) => {
        const related = a.relatedAbilities;
        [...(related?.affects || []), ...(related?.affectedBy || [])].forEach((name) => {
          if (!names.has(name)) {
            broken.push(`${j.name} ${a.name} -> ${name}`);
          }
        });
      });
    });

    expect(broken).toEqual([]);
  });

  it("removes NIN Assassinate at level 56, when Dream Within a Dream replaces it", () => {
    expect(job("NIN").abilities["Assassinate"].levelRemoved).toBe(56);
  });

  it("offers SGE Eukrasian Prognosis II from the level its predecessor is removed at", () => {
    const abilities = job("SGE").abilities;

    expect(abilities["Eukrasian Prognosis II"].levelAcquired).toBe(
      abilities["Eukrasian Prognosis"].levelRemoved
    );
  });
});
