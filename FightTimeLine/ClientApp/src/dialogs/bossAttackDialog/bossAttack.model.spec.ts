import { DamageType, IBossAbility, SyncOperation } from "../../core/Models";
import { factory } from "../../core/BossAttackProcessors";
import {
  changeType,
  conditionProblem,
  describeRule,
  filledFrom,
  formProblems,
  fromForm,
  newCondition,
  newGroup,
  parseTime,
  phaseOptions,
  pruned,
  removeNode,
  ruleProblems,
  sameAttack,
  toForm,
  toRule,
  toSyncSettings,
} from "./bossAttack.model";

// the key and its parameters, so a test reads what would be shown
const t = (key: string, params?: Record<string, unknown>) =>
  key.split(".").pop() + (params ? JSON.stringify(params) : "");

describe("bossAttack.model", () => {
  describe("parseTime", () => {
    it.each([
      ["01:30", "01:30"],
      ["1:30", "01:30"],
      [" 1:05 ", "01:05"],
      ["90", "01:30"],
      ["0", "00:00"],
      ["29:59", "29:59"],
    ])("reads %p as %p", (text, time) => {
      expect(parseTime(text)).toBe(time);
    });

    it.each(["", "abc", "1:60", "30:00", "1:2:3", "-0:05", ":30"])("refuses %p", (text) => {
      expect(parseTime(text)).toBeNull();
    });

    it("keeps a minus when signed", () => {
      expect(parseTime("-0:05", true)).toBe("-00:05");
      expect(parseTime("+0:05", true)).toBe("00:05");
      expect(parseTime("-0:00", true)).toBe("00:00");
    });
  });

  describe("the form", () => {
    const attack: IBossAbility = {
      name: "Akh Morn",
      offset: "01:30",
      type: DamageType.Magical,
      tags: ["Tank Buster"],
      rawDamage: 120000,
      color: "red",
      pinned: true,
      fflogsAttackSource: "cast",
    };

    it("gives back the attack it was made from", () => {
      const result = fromForm(toForm(attack), attack, undefined);

      expect(sameAttack(result, attack)).toBe(true);
      expect(result.pinned).toBe(true);
    });

    // the plan merges the change into the attack: a missing key would leave the old value
    it("clears an emptied field with null", () => {
      const form = { ...toForm({ ...attack, source: "Boss", description: "x" }), color: null, source: " ", description: "", rawDamage: null };

      const result = fromForm(form, attack, undefined);

      expect(result).toEqual(expect.objectContaining({ color: null, source: null, description: null, rawDamage: null }));
    });

    it("keeps whether the boss can be targeted, and clears it with null", () => {
      const marked = fromForm({ ...toForm(attack), untargetable: true }, attack, undefined);
      expect(marked.untargetable).toBe(true);
      expect(toForm(marked).untargetable).toBe(true);

      const cleared = fromForm({ ...toForm(marked), untargetable: false }, marked, undefined);
      expect(cleared.untargetable).toBeNull();
    });

    it("tidies the name, time and tags", () => {
      const form = { ...toForm(attack), name: " Akh Morn ", time: "5:3", tags: ["Raid", " Raid", ""] };

      const result = fromForm(form, attack, undefined);

      expect(result.name).toBe("Akh Morn");
      expect(result.offset).toBe("05:03");
      expect(result.tags).toEqual(["Tank Buster", "Raid"]);
    });

    describe("who the attack hits", () => {
      it("reads an attack saved before hit patterns from its tags, and offers the other tags only", () => {
        const form = toForm({ ...attack, tags: ["Raid", "Tank Buster"] });

        expect(form.hitPattern).toBe("targeted");
        expect(form.hitTargets).toEqual(["@target"]);
        expect(form.tags).toEqual(["Raid"]);
      });

      it("leaves such an attack as it was while its hit is not changed", () => {
        const old = { ...attack, tags: ["Raid", "Tank Buster", "Other"] };

        const result = fromForm(toForm(old), old, undefined);

        expect(result.tags).toEqual(["Raid", "Tank Buster", "Other"]);
        expect(result.hitPattern).toBeUndefined();
        expect(sameAttack(result, old)).toBe(true);
      });

      it("stores a changed hit, with the tag an older version reads it by", () => {
        const form = { ...toForm(attack), hitPattern: "stack" as const, hitTargets: ["@tanks", "j1"] };

        const result = fromForm(form, attack, undefined);

        expect(result.hitPattern).toBe("stack");
        expect(result.hitTargets).toEqual(["@tanks", "j1"]);
        expect(result.tags).toEqual(["Share Damage"]);
      });

      it("takes the picks away from a raidwide with null, as the plan merges the change", () => {
        const stacked = { ...attack, hitPattern: "stack" as const, hitTargets: ["j1"], tags: ["Share Damage"] };

        const result = fromForm({ ...toForm(stacked), hitPattern: "raidwide" }, stacked, undefined);

        expect(result.hitPattern).toBe("raidwide");
        expect(result.hitTargets).toBeNull();
        expect(result.tags).toEqual(["AoE"]);
      });

      it("saves an attack with a hit unchanged as it was", () => {
        const stacked = { ...attack, hitPattern: "stack" as const, hitTargets: ["j1", "@tanks"], tags: ["Share Damage", "Raid"] };

        expect(sameAttack(fromForm(toForm(stacked), stacked, undefined), stacked)).toBe(true);
      });
    });

    it("leaves the sync fields alone when they were not shown", () => {
      const synced = { ...attack, syncSettings: "{}", syncDowntime: "d1" };

      expect(fromForm(toForm(synced), synced, undefined)).toEqual(expect.objectContaining({ syncSettings: "{}", syncDowntime: "d1" }));
    });

    it("clears a sync field taken away", () => {
      const synced = { ...attack, syncSettings: "{}", syncDowntime: "d1" };
      const form = { ...toForm(synced), syncDowntime: null };

      expect(fromForm(form, synced, null)).toEqual(expect.objectContaining({ syncSettings: null, syncDowntime: null, syncPreDowntime: null }));
    });

    it("says what is missing", () => {
      expect(formProblems({ ...toForm(attack), name: " ", time: "" })).toEqual({ name: "nameRequired", time: "timeRequired" });
      expect(formProblems({ ...toForm(attack), time: "99:99" })).toEqual({ time: "timeFormat" });
      expect(formProblems(toForm(attack))).toEqual({});
    });

    it("takes empty fields for missing ones when comparing", () => {
      expect(sameAttack({ offset: "00:10", tags: [], color: null }, { offset: "00:10" })).toBe(true);
      expect(sameAttack({ offset: "00:10", tags: ["AoE"] }, { offset: "00:10" })).toBe(false);
    });
  });

  describe("the sync rule", () => {
    const saved = JSON.stringify({
      offset: "-0:3",
      condition: {
        operation: "and",
        operands: [
          { type: "name", description: "the cast", payload: { name: "Akh Morn" } },
          { operation: "or", operands: [{ type: "count", description: "", payload: { name: "Akh Morn", count: 2, countComparer: "e" } }] },
        ],
      },
    });

    it("reads and writes the rule an attack keeps", () => {
      const rule = toRule(saved);

      expect(rule.offset).toBe("-00:03");
      expect(rule.root.children.length).toBe(2);
      expect(JSON.parse(toSyncSettings(rule))).toEqual({ ...JSON.parse(saved), offset: "-00:03" });
    });

    it("starts empty without a rule, or with one it cannot read", () => {
      for (const s of [undefined, null, "", "not json", "{}"]) {
        const rule = toRule(s);
        expect(rule.root.children).toEqual([]);
        expect(rule.offset).toBe("00:00");
        expect(toSyncSettings(rule)).toBeNull();
      }
    });

    it("puts a single condition in a group", () => {
      const rule = toRule(JSON.stringify({ offset: "0:0", condition: { type: "name", description: "", payload: { name: "X" } } }));

      expect(rule.root.kind).toBe("group");
      expect(rule.root.children[0].kind).toBe("condition");
    });

    // an empty AND matches every event, so it moved the timeline at each one
    it("leaves out empty groups", () => {
      const root = newGroup(SyncOperation.And, [newGroup(), newGroup(SyncOperation.Or, [newGroup()])]);

      expect(pruned(root)).toBeNull();
      expect(toSyncSettings({ root, offset: "00:00" })).toBeNull();

      root.children.push(newCondition("name", "X"));
      expect(JSON.parse(toSyncSettings({ root, offset: "00:00" })).condition.operands.length).toBe(1);
    });

    it("saves only the fields of the condition's type", () => {
      const c = newCondition("name", "X");
      changeType(c, "time");
      c.payload.offset = "1:5";

      const saved = JSON.parse(toSyncSettings({ root: newGroup(SyncOperation.And, [c]), offset: "00:00" }));

      expect(saved.condition.operands[0].payload).toEqual({ offset: "01:05", offsetComparer: "ge" });
    });

    it("keeps the name when a condition changes between Name and Count", () => {
      const c = newCondition("name", "Akh Morn");

      changeType(c, "count");

      expect(c.payload).toEqual({ name: "Akh Morn", count: 1, countComparer: "e" });
    });

    it("removes a condition from inside a group", () => {
      const inner = newCondition();
      const root = newGroup(SyncOperation.And, [newGroup(SyncOperation.Or, [inner])]);

      expect(removeNode(root, inner)).toBe(true);
      expect((root.children[0] as any).children).toEqual([]);
    });

    it("finds the conditions that can never match", () => {
      const noComparer = newCondition("hp");
      delete noComparer.payload.hpComparer;
      const time = newCondition("time");

      expect(conditionProblem(newCondition("name"))).toBe("nameRequired");
      expect(conditionProblem(newCondition("count"))).toBe("nameRequired");
      expect(conditionProblem(noComparer)).toBe("comparerRequired");
      expect(conditionProblem(time)).toBe("timeFormat");
      expect(conditionProblem({ ...newCondition("hp"), payload: { hp: 120, hpComparer: "l" } })).toBe("hpRange");
      expect(conditionProblem(newCondition("type"))).toBeNull();
      expect(conditionProblem(newCondition("count", "X"))).toBeNull();
      expect(ruleProblems({ root: newGroup(SyncOperation.And, [time]), offset: "x" })).toEqual(["timeFormat", "offsetFormat"]);
    });

    it("writes a rule in a line", () => {
      const rule = toRule(saved);

      expect(describeRule(rule.root, t)).toBe('name{"name":"Akh Morn"} and count{"name":"Akh Morn","cmp":"=","count":2}');

      (rule.root.children[1] as any).children.push(newCondition("type"));
      expect(describeRule(rule.root, t)).toContain("(count");
      expect(describeRule(rule.root, t)).toContain(' or type{"type":"cast"})');
    });

    // the conditions the dialog makes are the ones the import understands
    it("makes conditions the import can evaluate", () => {
      const context = { startTime: 0, count: () => 2 };
      const event = { timestamp: 65000, type: "cast", ability: { name: "Akh Morn" } } as any;
      const time = newCondition("time");
      time.payload.offset = "1:00";
      const count = newCondition("count", "Akh Morn");
      count.payload.count = 2;

      const saved = JSON.parse(toSyncSettings({ root: newGroup(SyncOperation.And, [newCondition("name", "Akh Morn"), count, newCondition("type"), time]), offset: "00:00" }));

      saved.condition.operands.forEach((o) => {
        expect(factory(o.type, o.payload).process(event, context)).toBe(true);
      });
    });
  });

  describe("filledFrom", () => {
    it("takes all that makes the attack from the plan's one, and keeps the time and the phases", () => {
      const form = { ...toForm({ offset: "03:00" }), name: "akh", syncDowntime: "d1", syncPreDowntime: "d2" };
      const known: IBossAbility = {
        name: "Akh Morn",
        offset: "01:00",
        type: DamageType.Magical,
        tags: ["Share Damage", "Party"],
        source: "Bahamut",
        rawDamage: 100000,
        untargetable: true,
        color: "red",
        description: "Shield it",
        syncSettings: "{}",
        syncDowntime: "other",
        pinned: true,
      };

      expect(filledFrom(form, known)).toEqual({
        name: "Akh Morn",
        time: "03:00",
        type: DamageType.Magical,
        tags: ["Party"],
        source: "Bahamut",
        rawDamage: 100000,
        untargetable: true,
        hitPattern: "stack",
        hitTargets: ["@tanks"],
        color: "red",
        description: "Shield it",
        syncDowntime: "d1",
        syncPreDowntime: "d2",
      });
    });

    it("does not share the tags with the plan's attack", () => {
      const known: IBossAbility = { name: "Akh Morn", offset: "01:00", tags: ["Party"] };

      filledFrom(toForm({ offset: "03:00" }), known).tags.push("Late");

      expect(known.tags).toEqual(["Party"]);
    });
  });

  describe("phaseOptions", () => {
    it("lists the phases in time order and keeps a linked one that is gone", () => {
      const phases = [
        { id: "b", start: "05:00", end: "05:30" },
        { id: "a", start: "01:00", end: "01:30" },
      ];

      expect(phaseOptions(phases, ["a", "gone", "gone", null]).map((p) => p.id + (p.missing ? "!" : ""))).toEqual(["a", "b", "gone!"]);
    });
  });
});
