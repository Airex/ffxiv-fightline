import { columnsFor } from "./panel-columns";

describe("the columns of a toolbar panel", () => {
  it("is one when the panel fits the window", () => {
    expect(columnsFor(600, 838, 430, 1384)).toBe(1);
    expect(columnsFor(839, 838, 430, 1384)).toBe(1);
  });

  it("is as many as its height needs", () => {
    expect(columnsFor(1200, 838, 430, 1384)).toBe(2);
    expect(columnsFor(1900, 838, 340, 1384)).toBe(3);
  });

  it("is no more than the width allows, nor than three", () => {
    expect(columnsFor(2000, 600, 430, 900)).toBe(2);
    expect(columnsFor(9000, 400, 300, 3000)).toBe(3);
    expect(columnsFor(2000, 600, 430, 300)).toBe(1);
  });

  it("is one for a panel not yet drawn", () => {
    expect(columnsFor(1200, 0, 430, 1384)).toBe(1);
    expect(columnsFor(1200, 838, 0, 1384)).toBe(1);
  });
});
