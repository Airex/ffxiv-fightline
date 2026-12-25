import { abilitiesAt } from "../../core/JobChange";
import { IAbility } from "../../core/Models";
import { FFXIVJobRegistryService } from "../../services/jobregistry-ffxiv.service";

// The named groups of the counterparts (IAbility.counterpart): a name misspelled here or there
// does not fail anything, the ability only has no counterpart any more.
const GROUPS: Record<string, Record<string, string[]>> = {
  WAR: {
    "tank.major": ["Vengeance", "Damnation"], "tank.invuln": ["Holmgang"], "tank.party": ["Shake It Off"],
    "tank.short": ["Raw Intuition", "Bloodwhetting"], "tank.second": ["Thrill of Battle"], "tank.ally": ["Nascent Flash"], "tank.heal": ["Equilibrium"],
  },
  PLD: {
    "tank.major": ["Sentinel", "Guardian"], "tank.invuln": ["Hallowed Ground"], "tank.party": ["Divine Veil"],
    "tank.short": ["Sheltron", "Holy Sheltron"], "tank.second": ["Bulwark"], "tank.ally": ["Intervention"],
  },
  DRK: {
    "tank.major": ["Shadow Wall", "Shadowed Vigil"], "tank.invuln": ["Living Dead"], "tank.party": ["Dark Missionary"],
    "tank.short": ["The Blackest Night"], "tank.second": ["Dark Mind"], "tank.ally": ["Oblation"],
  },
  GNB: {
    "tank.major": ["Nebula", "Great Nebula"], "tank.invuln": ["Superbolide"], "tank.party": ["Heart of Light"],
    "tank.short": ["Heart of Stone", "Heart of Corundum"], "tank.second": ["Camouflage"], "tank.ally": ["Heart of Stone", "Heart of Corundum"], "tank.heal": ["Aurora"],
  },
  WHM: {
    "healer.party120": ["Temperance"], "healer.partyShort": ["Plenary Indulgence"], "healer.single": ["Aquaveil"],
    "healer.singleShield": ["Divine Benison"], "healer.big": ["Liturgy of the Bell"],
  },
  AST: {
    "healer.party120": ["Neutral Sect"], "healer.partyShort": ["Collective Unconscious"], "healer.single": ["Exaltation"],
    "healer.singleShield": ["Celestial Intersection"], "healer.big": ["Macrocosmos"],
  },
  SCH: {
    "healer.party120": ["Expedient"], "healer.partyShort": ["Sacred Soil"], "healer.single": ["Protraction"],
    "healer.gcdPartyShield": ["Succor", "Concitation"], "healer.gcdSingleShield": ["Adloquium"], "healer.big": ["Seraphism"],
  },
  SGE: {
    "healer.party120": ["Holos"], "healer.partyShort": ["Kerachole"], "healer.single": ["Taurochole"], "healer.singleShield": ["Haima"],
    "healer.gcdPartyShield": ["Eukrasian Prognosis", "Eukrasian Prognosis II"], "healer.gcdSingleShield": ["Eukrasian Diagnosis"], "healer.big": ["Philosophia"],
  },
  BRD: { "ranged.party": ["Troubadour"], "dps.partyMit": ["Troubadour"] },
  MCH: { "ranged.party": ["Tactician"], "dps.partyMit": ["Tactician"] },
  DNC: { "ranged.party": ["Shield Samba"], "dps.partyMit": ["Shield Samba"] },
};
// Feint and Addle are each other's, and with the ranged jobs' party mitigation the party mitigation of a DPS
["DRG", "MNK", "NIN", "SAM", "RPR", "VPR"].forEach((job) => (GROUPS[job] = { "dps.roleMit": ["Feint"], "dps.partyMit": ["Feint"] }));
["BLM", "RDM", "SMN", "PCT"].forEach((job) => (GROUPS[job] = { "dps.roleMit": ["Addle"], "dps.partyMit": ["Addle"] }));

const groupsOf = (a: IAbility): readonly string[] => (typeof a.counterpart === "string" ? [a.counterpart] : a.counterpart || []);

describe("the named groups of counterparts in the job data", () => {
  const registry = new FFXIVJobRegistryService();
  afterEach(() => registry.setLevel(100));

  it("are on exactly the abilities agreed, by the names the data has", () => {
    const found: typeof GROUPS = {};
    for (const job of registry.getJobs()) {
      found[job.name] = {};
      Object.values(job.abilities).forEach((a) => groupsOf(a).forEach((g) => (found[job.name][g] ||= []).push(a.name)));
      Object.values(found[job.name]).forEach((names) => names.sort());
    }
    const wanted = Object.fromEntries(
      Object.entries(GROUPS).map(([job, groups]) => [job, Object.fromEntries(Object.entries(groups).map(([g, names]) => [g, [...names].sort()]))])
    );
    expect(found).toEqual(wanted);
  });

  it("puts what protects oneself before what protects another player for the Gunbreaker, who has one ability for both", () => {
    for (const name of ["Heart of Stone", "Heart of Corundum"]) {
      expect(registry.getAbilityForJob("GNB", name).counterpart).toEqual(["tank.short", "tank.ally"]);
    }
  });

  it("name at least two jobs each", () => {
    const jobs: Record<string, Set<string>> = {};
    registry.getJobs().forEach((job) => Object.values(job.abilities).forEach((a) => groupsOf(a).forEach((g) => (jobs[g] ||= new Set()).add(job.name))));
    expect(Object.entries(jobs).filter(([, names]) => names.size < 2)).toEqual([]);
  });

  it.each([70, 80, 90, 100])("give a job at most one ability of a group at level %i", (level) => {
    registry.setLevel(level);
    const twice: string[] = [];
    for (const job of registry.getJobs()) {
      const groups = abilitiesAt(job, level).flatMap(groupsOf);
      groups.filter((g, i) => groups.indexOf(g) !== i).forEach((g) => twice.push(`${job.name} ${g}`));
    }
    expect(twice).toEqual([]);
  });
});
