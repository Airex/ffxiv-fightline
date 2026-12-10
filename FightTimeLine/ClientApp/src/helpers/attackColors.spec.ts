import { applyAttackColors } from "./attackColors";

describe("applyAttackColors", () => {
  it("sets the colours as CSS variables, hides a colour taken away and leaves a missing one to the default", () => {
    const root = document.createElement("div");
    root.style.setProperty("--atk-stack", "#123456");

    applyAttackColors({ AttackPhysical: "#ff0000", AttackRaidwide: "" }, root);

    expect(root.style.getPropertyValue("--atk-physical")).toBe("#ff0000");
    expect(root.style.getPropertyValue("--atk-raidwide")).toBe("transparent");
    expect(root.style.getPropertyValue("--atk-stack")).toBe("");
  });
});
