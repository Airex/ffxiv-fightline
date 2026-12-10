import { ActivatedRouteSnapshot, Route } from "@angular/router";
import { neverReuse, PageReuseStrategy, REUSE_PAGE, reuseTable, sameParams } from "./pageReuse";

const snapshot = (routeConfig: Route | null, params: Record<string, string>) =>
  ({ routeConfig, params } as unknown as ActivatedRouteSnapshot);

describe("PageReuseStrategy", () => {
  const strategy = new PageReuseStrategy();
  const table: Route = { path: "table/:fightId/:template", data: { [REUSE_PAGE]: reuseTable } };
  const fflogs: Route = { path: "table/fflogs/:code/:fight/:template", data: { [REUSE_PAGE]: neverReuse } };
  const plan: Route = { path: ":fightId" };

  it("keeps a page of a route without a rule, whatever its parameters", () => {
    expect(strategy.shouldReuseRoute(snapshot(plan, { fightId: "b" }), snapshot(plan, { fightId: "a" }))).toBe(true);
  });

  it("makes a new page for another route", () => {
    expect(strategy.shouldReuseRoute(snapshot(plan, { fightId: "a" }), snapshot(table, { fightId: "a", template: "defence" }))).toBe(false);
  });

  // the table page loads its plan once: going to another plan or table showed the old one
  it("keeps a table only for the same plan in the same table", () => {
    const now = snapshot(table, { fightId: "a", template: "defence" });

    expect(strategy.shouldReuseRoute(snapshot(table, { fightId: "a", template: "defence" }), now)).toBe(true);
    expect(strategy.shouldReuseRoute(snapshot(table, { fightId: "a", template: "mitigations" }), now)).toBe(false);
    expect(strategy.shouldReuseRoute(snapshot(table, { fightId: "b", template: "defence" }), now)).toBe(false);
  });

  // New on a table that was itself started new: the router still has /table/new/… as its link
  it("makes a new page for every new plan in a table", () => {
    const now = snapshot(table, { fightId: "new", template: "defence" });

    expect(strategy.shouldReuseRoute(snapshot(table, { fightId: "new", template: "defence" }), now)).toBe(false);
  });

  it("makes a new page for every plan made from a report", () => {
    const params = { code: "abc", fight: "3", template: "defence" };

    expect(strategy.shouldReuseRoute(snapshot(fflogs, params), snapshot(fflogs, params))).toBe(false);
  });
});

describe("sameParams", () => {
  it("compares every name of either side", () => {
    expect(sameParams({ a: "1" }, { a: "1" })).toBe(true);
    expect(sameParams({ a: "1" }, { a: "2" })).toBe(false);
    expect(sameParams({ a: "1" }, { a: "1", b: "2" })).toBe(false);
    expect(sameParams({}, {})).toBe(true);
  });
});
