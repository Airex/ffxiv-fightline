import { VersionBarComponent } from "./versionBar.component";

describe("the version comparison bar", () => {
  it("shows the counts of the comparison, and nothing without one", () => {
    const bar = new VersionBarComponent();
    const counts = { usesMoved: 2, usesAdded: 1, usesRemoved: 0, attacks: 3, other: 1 };

    bar.diff = { changes: [], counts };
    expect(bar.counts).toEqual(counts);

    bar.diff = undefined;
    expect(bar.counts).toBeUndefined();
  });
});
