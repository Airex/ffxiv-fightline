import { AttackSequence, LAST_SECOND } from "../../core/AttackSequences";
import {
  AttackSequenceData,
  formProblem,
  MAX_ATTACKS,
  MAX_NAME_LENGTH,
  nextTime,
  readRows,
  replacedBy,
  rowsOf,
  sequenceFrom,
  SequenceRow,
  sortRows,
  timeOf,
} from "./attackSequence.model";

const opening = (): AttackSequence => ({
  id: "s1",
  name: "Opening",
  attacks: [
    { at: 0, attack: { name: "Akh Rhai" } },
    { at: 10, attack: { name: "Akh Morn" } },
    { at: 70, attack: { name: "Gigaflare" } },
  ],
});

const data = (more: Partial<AttackSequenceData> = {}): AttackSequenceData => ({
  sequence: opening(),
  isNew: false,
  others: [{ name: "Adds" }],
  room: true,
  players: [],
  editAttack: () => Promise.resolve(undefined),
  ...more,
});

const row = (id: number, time: string, name = "Attack " + id): SequenceRow => ({ id, time, attack: { name } });

describe("attackSequence.model", () => {
  it("shows each attack with its time after the first", () => {
    expect(rowsOf(opening()).map((r) => `${r.id} ${r.time} ${r.attack.name}`)).toEqual(["0 0:00 Akh Rhai", "1 0:10 Akh Morn", "2 1:10 Gigaflare"]);
  });

  it("reads the time of a row, or none", () => {
    expect(timeOf(row(0, "1:10"))).toBe(70);
    expect(timeOf(row(0, "12"))).toBe(12);
    expect(timeOf(row(0, ""))).toBeNull();
    expect(timeOf(row(0, "later"))).toBeNull();
    expect(timeOf(row(0, String(LAST_SECOND + 1)))).toBeNull();
  });

  it("puts the rows in the order of their times, a time that is none last, equal times as they were", () => {
    const rows = [row(0, "0:30"), row(1, "x"), row(2, "0:05"), row(3, "30"), row(4, "0:00")];

    expect(sortRows(rows).map((r) => r.id)).toEqual([4, 2, 0, 3, 1]);
    expect(rows.map((r) => r.id)).toEqual([0, 1, 2, 3, 4]);
  });

  describe("readRows", () => {
    it("counts the times from the earliest attack", () => {
      const read = readRows([row(0, "0:30", "B"), row(1, "0:12", "A"), row(2, "1:00", "C")]);

      expect(read.attacks.map((a) => `${a.at} ${a.attack.name}`)).toEqual(["0 A", "18 B", "48 C"]);
      expect(read.bad).toEqual([]);
    });

    it("names the rows whose time is none, and leaves them out", () => {
      const read = readRows([row(0, "0:30"), row(1, "soon"), row(2, "")]);

      expect(read.bad).toEqual([1, 2]);
      expect(read.attacks).toHaveLength(1);
    });
  });

  describe("formProblem", () => {
    const rows = rowsOf(opening());

    it("is none for a sequence that can be kept", () => {
      expect(formProblem(data(), "Opening", rows)).toBeNull();
    });

    it("asks for times that are times before anything else", () => {
      expect(formProblem(data(), "", [row(0, "x")])).toBe("badTime");
    });

    it("asks for a name of a fitting length and for attacks", () => {
      expect(formProblem(data(), " ", rows)).toBe("nameRequired");
      expect(formProblem(data(), "n".repeat(MAX_NAME_LENGTH + 1), rows)).toBe("nameTooLong");
      expect(formProblem(data(), "Opening", [])).toBe("attacksRequired");
      expect(formProblem(data(), "Opening", Array.from({ length: MAX_ATTACKS + 1 }, (_, i) => row(i, String(i))))).toBe("tooManyAttacks");
    });

    it("takes no new sequence without room, unless it replaces one", () => {
      const full = data({ isNew: true, room: false });

      expect(formProblem(full, "One more", rows)).toBe("full");
      expect(formProblem(full, "adds", rows)).toBeNull();
      // a sequence that is kept already takes no new place
      expect(formProblem(data({ room: false }), "Opening", rows)).toBeNull();
    });
  });

  it("names the other sequence that the name would replace", () => {
    expect(replacedBy(data(), " ADDS ")).toBe("Adds");
    expect(replacedBy(data(), "Opening")).toBeNull();
    expect(replacedBy(data(), "")).toBeNull();
  });

  it("gives the sequence as it is typed, with its id", () => {
    const rows = [row(0, "0:20", "Late"), row(1, "0:05", "Early")];

    expect(sequenceFrom(data(), "  Renamed ", rows)).toEqual({
      id: "s1",
      name: "Renamed",
      attacks: [{ at: 0, attack: { name: "Early" } }, { at: 15, attack: { name: "Late" } }],
    });
  });

  it("starts an added attack 5 seconds after the last one", () => {
    expect(nextTime([])).toBe("0:00");
    expect(nextTime([row(0, "0:10"), row(1, "1:00"), row(2, "x")])).toBe("1:05");
    expect(nextTime([row(0, String(LAST_SECOND))])).toBe("59:59");
  });
});
