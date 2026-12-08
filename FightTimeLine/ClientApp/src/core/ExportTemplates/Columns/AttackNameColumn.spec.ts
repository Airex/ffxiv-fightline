import { IExportItemCommon } from "../../ExportModels";
import { BossAttackMap } from "../../Maps";
import { IBossAbility } from "../../Models";
import { AttackDamageColumn } from "./AttackNameColumn";

describe("AttackDamageColumn", () => {
  const cellText = (rawDamage: unknown) =>
    (
      new AttackDamageColumn().buildCell(null, {
        attack: { rawDamage } as IBossAbility,
      } as BossAttackMap).items[0] as IExportItemCommon
    ).text;

  it("shows the damage of an attack", () => {
    expect(cellText(123456)).toBe("123456");
    expect(cellText(1234.6)).toBe("1235");
    expect(cellText(0)).toBe("0");
  });

  it("shows nothing for an attack without damage", () => {
    expect(cellText(undefined)).toBe("");
    expect(cellText(null)).toBe("");
    expect(cellText(NaN)).toBe("");
    expect(cellText(Infinity)).toBe("");
  });
});
