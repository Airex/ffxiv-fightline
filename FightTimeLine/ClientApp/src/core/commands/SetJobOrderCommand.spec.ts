import { DataGroup, DataItem } from "ngx-vis";
import { DataSet } from "vis-data";
import { createController } from "../../tests/testFunctions";
import { Holders } from "../Holders";
import { ITimelineContainer } from "../Holders/BaseHolder";
import { CommandFactory } from "../CommandFactory";
import { SetJobOrderCommand, jobOrder } from "./SetJobOrderCommand";
import { SetUnreadJobsCommand } from "./SetUnreadJobsCommand";

function newPlan() {
  localStorage.setItem("lang", "en");
  const container = () => ({ items: new DataSet<DataItem>([], {}), groups: new DataSet<DataGroup>([], {}) }) as ITimelineContainer;
  const main = container();
  const holders = new Holders(main, container());
  const controller = createController(holders);
  ["war", "sch", "drg"].forEach((id) => controller.party.addJob(id, id.toUpperCase()));
  return { holders, controller, rows: main.groups };
}

describe("SetJobOrderCommand", () => {
  afterEach(() => localStorage.clear());

  it("puts the jobs in the order given, the others below, and back on undo", () => {
    const { holders, controller, rows } = newPlan();
    expect(jobOrder(holders)).toEqual(["war", "sch", "drg"]);

    controller.history.execute(new SetJobOrderCommand(["drg", "war"]));
    expect(jobOrder(holders)).toEqual(["drg", "war", "sch"]);
    // the rows of the abilities go with their job
    const rowValue = (id: string) => Math.min(...holders.abilities.getByParentId(id).map((a) => Number((rows.get(a.id) as { value?: number })?.value)));
    expect(rowValue("drg")).toBeLessThan(rowValue("war"));
    expect(rowValue("war")).toBeLessThan(rowValue("sch"));

    controller.history.undo();
    expect(jobOrder(holders)).toEqual(["war", "sch", "drg"]);
  });

  it("reaches the others as a command they read", () => {
    const other = newPlan();
    const command = new CommandFactory().createFromData({ name: "setJobOrder", params: { ids: ["sch", 5, "war"] } }, {} as any);
    other.controller.history.execute(command);

    expect(jobOrder(other.holders)).toEqual(["sch", "war", "drg"]);
  });
});

describe("SetUnreadJobsCommand", () => {
  afterEach(() => localStorage.clear());

  const xyz = { id: "xyz", name: "XYZ", order: 3 } as any;
  const xyzUse = { id: "u1", job: "xyz", name: "Thing", start: "00:10", settings: "null" } as any;

  it("sets the jobs this page does not know, and puts the ones before back on undo", () => {
    const { holders, controller } = newPlan();

    controller.history.execute(new SetUnreadJobsCommand({ jobs: [xyz], abilities: [xyzUse], savedOrder: ["war", "xyz"] }));
    expect(holders.unreadJobs).toEqual({ jobs: [xyz], abilities: [xyzUse], savedOrder: ["war", "xyz"] });

    controller.history.undo();
    expect(holders.unreadJobs.jobs).toEqual([]);
  });

  it("keeps out a job this page shows, as a page that knows the job has it", () => {
    const { holders, controller } = newPlan();
    const war = { id: "war", name: "WAR", order: 0 } as any;
    const warUse = { id: "u2", job: "war", name: "Rampart", start: "00:10", settings: "null" } as any;

    const command = new CommandFactory().createFromData(
      { name: "setUnreadJobs", params: { jobs: [war, xyz, "no job"], abilities: [warUse, xyzUse], savedOrder: ["war", 1, "xyz"] } },
      {} as any
    );
    controller.history.execute(command);

    expect(holders.unreadJobs).toEqual({ jobs: [xyz], abilities: [xyzUse], savedOrder: ["war", "xyz"] });
  });
});
