import { Actor, ActorType } from "../../core/FFLogs";
import { IJob } from "../../core/Models";
import { firstPick, importNote, isOwn, NOTE_SKIPPED, PlayerRow, playerRows } from "./rotationImport.model";

describe("rotationImport.model", () => {
  const player = (id: number, name: string, type: string, fights = [1], server?: string): Actor => ({
    id, guid: 0, name, type: type as ActorType, fights: fights.map((f) => ({ id: f })), ...(server ? { server } : {}),
  });
  const jobs = [
    { name: "WHM", fullName: "White Mage", icon: "whm.png" },
    { name: "PLD", fullName: "Paladin", icon: "pld.png" },
    { name: "BLM", fullName: "Black Mage", icon: "blm.png" },
  ] as unknown as IJob[];

  describe("the players of a pull", () => {
    const report = {
      friendlies: [
        player(1, "Player Bee", "BlackMage", [1], "World"),
        player(2, "Player Ay", "WhiteMage", [1], "World"),
        player(3, "Player Cee", "Paladin", [1, 2], "World"),
        player(4, "Player Dee", "Paladin", [2], "World"),
        player(5, "Limit Break", "LimitBreak", [1]),
        player(6, "Player Eee", "BlueMage", [1], "World"),
      ],
    };

    it("lists the players of that pull with a known job: those of the planner by role, then the others", () => {
      const rows = playerRows(report, 1, jobs, ["WHM", "PLD"], []);

      expect(rows.map((r) => [r.id, r.job, r.inPlanner, r.own])).toEqual([
        [3, "PLD", true, false],
        [2, "WHM", true, false],
        [1, "BLM", false, false],
      ]);
      expect(rows[1]).toEqual({
        id: 2, name: "Player Ay", server: "World", job: "WHM", jobName: "White Mage", jobIcon: "whm.png", inPlanner: true, own: false,
      });
    });

    it("puts the user's own character first", () => {
      const rows = playerRows(report, 1, jobs, ["WHM", "PLD"], [{ name: "player ay", server: "world" }]);

      expect(rows.map((r) => r.id)).toEqual([2, 3, 1]);
      expect(rows[0].own).toBe(true);
    });

    it("does not count a character of a job the planner lacks as the user's to pick", () => {
      const rows = playerRows(report, 1, jobs, ["WHM", "PLD"], [{ name: "Player Bee", server: "World" }]);

      expect(rows.find((r) => r.id === 1)?.own).toBe(false);
      expect(firstPick(rows)).toBeNull();
    });

    it("gives the job's code as its name when the app has no icon for it", () => {
      const rows = playerRows(report, 1, [], ["WHM", "PLD"], []);

      expect(rows[0].jobName).toBe("PLD");
      expect(rows[0].jobIcon).toBeNull();
    });
  });

  describe("telling the user's own character", () => {
    it("matches the name and the server, without case, spaces or dashes", () => {
      expect(isOwn({ name: "Player Ay", server: "Twin Adder" }, [{ name: "player ay", server: "TwinAdder" }])).toBe(true);
      expect(isOwn({ name: "Player Ay", server: "World" }, [{ name: "Player Ay", server: "Other" }])).toBe(false);
      expect(isOwn({ name: "Player Ay", server: "World" }, [{ name: "Player Bee", server: "World" }])).toBe(false);
    });

    it("matches by name when the report has no server", () => {
      expect(isOwn({ name: "Player Ay" }, [{ name: "Player Ay", server: "World" }])).toBe(true);
      expect(isOwn({ name: "", server: "World" }, [{ name: "", server: "World" }])).toBe(false);
    });
  });

  describe("the player picked first", () => {
    const row = (id: number, inPlanner: boolean, own = false): PlayerRow => ({
      id, name: "", server: "", job: "WHM", jobName: "", jobIcon: null, inPlanner, own,
    });

    it("is the user's own character", () => {
      expect(firstPick([row(1, true), row(2, true, true)])).toBe(2);
    });

    it("is the only one that can be imported, else none", () => {
      expect(firstPick([row(1, false), row(2, true)])).toBe(2);
      expect(firstPick([row(1, true), row(2, true)])).toBeNull();
      expect(firstPick([])).toBeNull();
    });
  });

  describe("the note after an import", () => {
    const result = {
      steps: 212,
      skipped: [] as { id: number; name: string; count: number }[],
      buffs: [] as { key: string; uses: number; early: number }[],
      statsFromLog: false,
      speedEstimated: false,
      potionEstimated: false,
    };
    const name = (key: string) => key.toUpperCase();

    it("says how many steps came in, and nothing else when there is nothing else", () => {
      expect(importNote(result, 0, name)).toEqual([{ key: "rotation.import.note.steps", params: { count: 212 } }]);
    });

    it("counts the steps that cannot be used, the skipped actions and the party's buffs", () => {
      const parts = importNote({
        ...result,
        skipped: [{ id: 7, name: "Attack", count: 180 }, { id: 3, name: "Sprint", count: 1 }],
        buffs: [{ key: "AST.divination", uses: 3, early: 0 }, { key: "SCH.chain", uses: 0, early: 0 }],
        statsFromLog: true,
      }, 4, name);

      expect(parts).toEqual([
        { key: "rotation.import.note.steps", params: { count: 212 } },
        { key: "rotation.import.note.errors", params: { count: 4 } },
        { key: "rotation.import.note.skipped", params: { count: 181, list: "Attack ×180, Sprint" } },
        { key: "rotation.import.note.buffs", params: { list: "AST.DIVINATION" } },
        { key: "rotation.import.note.stats" },
      ]);
    });

    it("names a few skipped actions and ends the list with an ellipsis", () => {
      const skipped = Array.from({ length: NOTE_SKIPPED + 2 }, (_, i) => ({ id: i, name: `Action ${i}`, count: 2 }));
      const part = importNote({ ...result, skipped }, 0, name)[1];

      expect(part.params.list).toBe("Action 0 ×2, Action 1 ×2, Action 2 ×2, Action 3 ×2, …");
      expect(part.params.count).toBe(12);
    });

    it("says the speed was estimated, and that the potion's time is a guess", () => {
      expect(importNote({ ...result, speedEstimated: true, potionEstimated: true }, 0, name).map((p) => p.key)).toEqual([
        "rotation.import.note.steps", "rotation.import.note.speed", "rotation.import.note.potion",
      ]);
    });
  });
});
