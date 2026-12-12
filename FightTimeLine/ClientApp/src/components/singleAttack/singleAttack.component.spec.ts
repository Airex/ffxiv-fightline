import { Subject } from "rxjs";
import { aoe, boss, damage, hp, job, notHealed, play } from "../../tests/testFunctions";
import { SidepanelParams } from "../sidepanel/ISidePanelComponent";
import { SingleAttackComponent } from "./singleAttack.component";

afterEach(() => {
  localStorage.clear();
});

/** The attack panel of the attack named, on a plan made with play(). */
function panel(p: ReturnType<typeof play>, name: string): SingleAttackComponent {
  const attack = p.holders.bossAttacks.getByName(name)[0];
  const visStorage = {
    holders: p.holders,
    presenter: { fightLevel: 100, view: {}, filter: {} },
  };
  const data = { items: [attack], mode: "default", refresh: new Subject<void>() } as unknown as SidepanelParams;
  return new SingleAttackComponent(visStorage as never, { dispatch: jest.fn() } as never, data);
}

describe("SingleAttackComponent: healing needed", () => {
  const party = [job("WAR", hp(100000)), job("WHM", hp(60000))];

  it("shows, before the hit after a chain, what each player must get back and in how long", () => {
    const p = play(
      ...party,
      boss("0:10", "First", damage(40000), aoe),
      boss("0:13", "Second", damage(15000), aoe, notHealed("WAR", "WHM")),
      boss("0:25", "Third", damage(1000), aoe)
    );

    const healing = panel(p, "Third").healing;
    expect(healing.rows.map((r) => [r.name, Math.round(r.amount), r.seconds, r.after, r.dies])).toEqual([
      ["WAR", 55000, 12, "Second (00:13)", false],
      ["WHM", 55000, 12, "Second (00:13)", false],
    ]);
    expect(healing.total).toBeCloseTo(110000);
    expect(panel(p, "Second").healing).toBeUndefined();
  });

  it("shows nothing for a plan without a hit marked not healed", () => {
    const p = play(...party, boss("0:10", "First", damage(40000), aoe), boss("0:25", "Second", damage(40000), aoe));
    expect(panel(p, "Second").healing).toBeUndefined();
  });
});

describe("SingleAttackComponent: its actions", () => {
  it("asks to copy the attack, and to repeat it", () => {
    const p = play(job("WAR", hp(100000)), boss("00:10", "Raidwide", aoe, damage(50000)));
    const attack = p.holders.bossAttacks.getByName("Raidwide")[0];
    const dispatch = jest.fn();
    const data = { items: [attack], mode: "default", refresh: new Subject<void>() } as unknown as SidepanelParams;
    const view = new SingleAttackComponent({ holders: p.holders, presenter: { fightLevel: 100, view: {}, filter: {} } } as never, { dispatch } as never, data);

    view.copy();
    view.repeat();

    expect(dispatch.mock.calls).toEqual([["attackCopy", [attack.id]], ["attacksRepeat", [attack.id]]]);
  });
});
