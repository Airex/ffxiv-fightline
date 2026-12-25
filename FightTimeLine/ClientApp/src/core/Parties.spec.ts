import {
  createMember,
  createParty,
  findMember,
  jobsToAdd,
  loadParties,
  membersInPlan,
  partyFromPlan,
  partyStatsOf,
  readParties,
  removeMemberJob,
  saveParties,
  selectedParty,
  setMemberJob,
  uniquePartyName,
  updateMember,
  updatePartyFromPlan,
  replacePartyOf,
} from "./Parties";

describe("Parties", () => {
  describe("reading", () => {
    it("starts empty without stored parties, or with a value it cannot read", () => {
      [undefined, null, "x", [], { parties: "x" }].forEach((raw) => expect(readParties(raw)).toEqual({ version: 1, parties: [] }));
    });

    it("leaves out what it cannot read and keeps the rest", () => {
      const read = readParties({
        parties: [
          "broken",
          {
            id: "p", name: " Static ", members: [
              { id: "m", name: "Ann", mainJob: "WHM", jobs: { WHM: { stats: { hp: 5, bad: "x" }, source: "plan", updatedAt: 3 } } },
              { id: "n", name: "No job", jobs: {} },
            ],
          },
        ],
        selected: "nope",
      });

      expect(read.parties).toEqual([{
        id: "p", name: "Static",
        members: [{ id: "m", name: "Ann", mainJob: "WHM", jobs: { WHM: { stats: { hp: 5 }, source: "plan", updatedAt: 3 } } }],
      }]);
      expect(read.selected).toBeUndefined();
    });

    it("loads what it saves", () => {
      const store = new Map<string, unknown>();
      const local = { getObject: <T>(k: string) => store.get(k) as T, setObject: (k: string, v: object) => store.set(k, JSON.parse(JSON.stringify(v))) };
      const parties = { version: 1 as const, parties: [createParty("A", [createMember("Ann", "WHM", { hp: 1 }, "manual", 7)])], selected: undefined as string };
      parties.selected = parties.parties[0].id;

      saveParties(local, parties);

      expect(loadParties(local)).toEqual(parties);
    });
  });

  it("opens on the party chosen last, else the first", () => {
    const a = createParty("A");
    const b = createParty("B");
    expect(selectedParty({ version: 1, parties: [a, b], selected: b.id })).toBe(b);
    expect(selectedParty({ version: 1, parties: [a, b] })).toBe(a);
    expect(selectedParty({ version: 1, parties: [] })).toBeUndefined();
  });

  it("names a party with a name no party has", () => {
    expect(uniquePartyName("Party", [])).toBe("Party");
    expect(uniquePartyName("Party", [createParty("party"), createParty("Party 2")])).toBe("Party 3");
  });

  describe("gear sets", () => {
    const gear = { page: "bis|war|current", set: 1, name: "2.50" };
    const stored = (stats: unknown) =>
      readParties({ version: 1, parties: [{ id: "p", name: "Static", members: [{ id: "m", name: "Ann", mainJob: "WAR", jobs: { WAR: { stats } } }] }] })
        .parties[0].members[0].jobs.WAR.stats;

    it("are kept with the stats", () => {
      expect(stored({ hp: 5, gear: { ...gear, edited: true, more: 1 } })).toEqual({ hp: 5, gear: { ...gear, edited: true } });
    });

    it("are left out when they are none, a number too", () => {
      [5, null, "x", { ...gear, page: "javascript:alert(1)" }].forEach((raw) => expect(stored({ hp: 5, gear: raw })).toEqual({ hp: 5 }));
    });
  });

  describe("members", () => {
    it("sets and removes a member's jobs", () => {
      const member = setMemberJob(createMember("Ann", "WHM", { hp: 1 }, "manual", 1), "SCH", { hp: 2 }, "plan", 5);

      expect(member.jobs.SCH).toEqual({ stats: { hp: 2 }, source: "plan", updatedAt: 5 });
      expect(removeMemberJob(member, "WHM").mainJob).toBe("SCH");
      expect(removeMemberJob(member, "SCH").mainJob).toBe("WHM");
    });

    it("keeps no reference to the stats it is given", () => {
      const stats = { hp: 1 };
      const member = createMember("Ann", "WHM", stats);
      stats.hp = 2;
      expect(member.jobs.WHM.stats.hp).toBe(1);
    });

    it("finds a plan's player by name, preferring a member who plays the job", () => {
      const a = createParty("A", [createMember("Ann", "WHM", {})]);
      const b = createParty("B", [createMember("ann ", "SCH", {})]);

      expect(findMember([a, b], "Ann", "SCH")?.partyId).toBe(b.id);
      expect(findMember([a, b], "ANN")?.partyId).toBe(a.id);
      expect(findMember([a, b], "Bob")).toBeUndefined();
      expect(findMember([a, b], undefined)).toBeUndefined();
    });

    it("changes one member and leaves the others", () => {
      const ann = createMember("Ann", "WHM");
      const bob = createMember("Bob", "WAR");
      const party = createParty("A", [ann, bob]);
      const changed = updateMember({ version: 1, parties: [party] }, { partyId: party.id, memberId: bob.id }, (m) => ({ ...m, name: "Rob" }));

      expect(changed.parties[0].members.map((m) => m.name)).toEqual(["Ann", "Rob"]);
      expect(party.members[1].name).toBe("Bob");
    });
  });

  describe("plans", () => {
    const plan = [
      { job: "WAR", actorName: "Bob", fullName: "Warrior", stats: { hp: 120000 } },
      { job: "WHM", fullName: "White Mage", stats: { hp: 80000 } },
    ];

    it("makes a party of a plan, naming a job without a player after the job", () => {
      const party = partyFromPlan("Static", plan, 9);

      expect(party.members.map((m) => [m.name, m.mainJob, m.jobs[m.mainJob]])).toEqual([
        ["Bob", "WAR", { stats: { hp: 120000 }, source: "plan", updatedAt: 9 }],
        ["White Mage", "WHM", { stats: { hp: 80000 }, source: "plan", updatedAt: 9 }],
      ]);
    });

    it("adds a party to a plan as each member's main job", () => {
      const ann = setMemberJob(createMember("Ann", "WHM", { hp: 1 }), "SCH", { hp: 2 }, "manual");
      const sub = createMember("Sub", "DRG");

      expect(jobsToAdd([ann, sub])).toEqual([
        { name: "WHM", actorName: "Ann", stats: { hp: 1 } },
        { name: "DRG", actorName: "Sub", stats: undefined },
      ]);
    });

    it("updates the members a plan has, and adds those it lacks", () => {
      const bob = createMember("bob", "PLD", { hp: 1 });
      const healer = createMember("Ann", "WHM", { hp: 2 });
      const party = createParty("A", [bob, healer]);

      const result = updatePartyFromPlan(party, [...plan, { job: "DRG", actorName: "Cid", fullName: "Dragoon", stats: { hp: 3 } }], 9);

      expect(result).toMatchObject({ added: 1, updated: 2 });
      const [b, a, c] = result.party.members;
      expect(b.jobs.WAR.stats.hp).toBe(120000);
      expect(b.jobs.PLD.stats.hp).toBe(1);
      expect(b.mainJob).toBe("PLD");
      expect(a.jobs.WHM).toEqual({ stats: { hp: 80000 }, source: "plan", updatedAt: 9 });
      expect(c.name).toBe("Cid");
    });

    it("adds a job without a player when two members play it", () => {
      const party = createParty("A", [createMember("Ann", "WHM"), createMember("Eve", "WHM")]);

      expect(updatePartyFromPlan(party, [plan[1]]).added).toBe(1);
    });

    it("knows which members a plan has", () => {
      const ann = createMember("Ann", "WHM");
      const bob = createMember("Bob", "WAR");
      expect(membersInPlan([ann, bob], [{ job: "SCH", actorName: "ann" }])).toEqual(new Set([ann.id]));
    });
  });
});

describe("replacing a plan's party", () => {
  const alice = { name: "WAR", actorName: "Alice", stats: { hp: 124000 } };
  const dan = { name: "WHM", actorName: "Dan" };
  const eve = { name: "SGE", actorName: "Eve" };

  it("keeps a job a member plays, removes the others and adds the members left", () => {
    const r = replacePartyOf([alice, dan, eve], [
      { id: "j1", job: "WAR", actorName: "Bob" },
      { id: "j2", job: "WHM" },
      { id: "j3", job: "BLM", actorName: "Cid" },
    ]);

    expect(r.keep).toEqual([{ id: "j1", member: alice }, { id: "j2", member: dan }]);
    expect(r.remove).toEqual(["j3"]);
    expect(r.add).toEqual([eve]);
  });

  it("keeps the job with the member's name first, of two jobs alike", () => {
    const zed = { name: "WAR", actorName: "Zed" };
    const r = replacePartyOf([alice], [
      { id: "j1", job: "WAR", actorName: "Zed" },
      { id: "j2", job: "WAR", actorName: " alice " },
    ]);

    expect(r.keep).toEqual([{ id: "j2", member: alice }]);
    expect(r.remove).toEqual(["j1"]);

    // two members of one job: each keeps their own
    const both = replacePartyOf([alice, zed], [
      { id: "j1", job: "WAR", actorName: "Zed" },
      { id: "j2", job: "WAR", actorName: "Alice" },
    ]);
    expect(both.keep).toEqual([{ id: "j2", member: alice }, { id: "j1", member: zed }]);
  });

  it("does not keep a job for a member of the same name who plays another job", () => {
    const r = replacePartyOf([{ name: "PLD", actorName: "Alice" }], [{ id: "j1", job: "WAR", actorName: "Alice" }]);

    expect(r.keep).toEqual([]);
    expect(r.remove).toEqual(["j1"]);
    expect(r.add).toEqual([{ name: "PLD", actorName: "Alice" }]);
  });

  it("removes every job for an empty party", () => {
    expect(replacePartyOf([], [{ id: "j1", job: "WAR" }])).toEqual({ keep: [], remove: ["j1"], add: [] });
  });
});

describe("partyStatsOf", () => {
  const bob = setMemberJob(createMember("Bob", "WAR", { hp: 1 }), "PLD", { hp: 2 }, "manual");
  const storage = { version: 1 as const, parties: [createParty("Pugs", [createMember("bob", "DRK")]), createParty("Static", [bob])] };

  it("gives the player's stats for the job and the party they are kept in", () => {
    expect(partyStatsOf(storage, " BOB ", "PLD")).toEqual({ party: "Static", stats: { hp: 2 } });
  });

  it("gives nothing without stats for the job, for another player or for none", () => {
    expect(partyStatsOf(storage, "Bob", "GNB")).toBeUndefined();
    expect(partyStatsOf(storage, "Ann", "PLD")).toBeUndefined();
    expect(partyStatsOf(storage, undefined, "PLD")).toBeUndefined();
  });
});
