import { ElementRef } from "@angular/core";
import { TranslateService } from "@ngx-translate/core";
import { SupportedLanguages } from "../../../../core/Models";
import { createMember, createParty, PartyStorage } from "../../../../core/Parties";
import { FFXIVJobRegistryService } from "../../../../services/jobregistry-ffxiv.service";
import { SettingsDialogPartiesTabComponent } from "./parties.component";

describe("SettingsDialogPartiesTabComponent", () => {
  const registry = new FFXIVJobRegistryService();
  const translate = { instant: (key: string) => key } as unknown as TranslateService;
  let parties: PartyStorage;

  const create = () => {
    const component = new SettingsDialogPartiesTabComponent(translate, new ElementRef(document.createElement("div")));
    component.parties = parties;
    component.jobs = registry.getJobs();
    component.language = SupportedLanguages.en;
    component.ngOnInit();
    return component;
  };

  beforeEach(() => {
    parties = { version: 1, parties: [createParty("Static", [createMember("Ann", "WHM", { hp: 1 })])] };
  });

  it("lists the jobs by role, with their full names", () => {
    const component = create();
    expect(component.jobOptions[0].job.role).toBe(0);
    expect(component.option("WHM")?.fullName).toBe("White Mage");
  });

  it("makes a new party with a name no party has, and shows it", () => {
    const component = create();
    component.addParty();

    expect(parties.parties.map((p) => p.name)).toEqual(["Static", "fightline.toolbar.addjob.party.defaultName"]);
    expect(component.party).toBe(parties.parties[1]);
  });

  it("keeps a party's name when it is emptied", () => {
    const component = create();
    component.rename(parties.parties[0], "  ");
    expect(parties.parties[0].name).toBe("Static");
    component.rename(parties.parties[0], " Raid ");
    expect(parties.parties[0].name).toBe("Raid");
  });

  it("removes a party and shows the next", () => {
    parties.parties.push(createParty("Alt"));
    const component = create();
    component.removeParty(parties.parties[0]);

    expect(parties.parties.map((p) => p.name)).toEqual(["Alt"]);
    expect(component.party?.name).toBe("Alt");
  });

  it("adds a member with a name and a job, and opens it", () => {
    const component = create();
    expect(component.canAddMember).toBe(false);
    component.newName = " Bob ";
    component.newJob = "WAR";
    component.addMember();

    const bob = parties.parties[0].members[1];
    expect(bob).toMatchObject({ name: "Bob", mainJob: "WAR", jobs: { WAR: { stats: {}, source: "manual" } } });
    expect(component.editing).toBe(bob.id);
    expect(component.newName).toBe("");
  });

  it("edits a member's jobs and stats", () => {
    const component = create();
    const ann = parties.parties[0].members[0];

    component.addMemberJob(ann, "SCH");
    component.setMainJob(ann, "SCH");
    component.setStat(ann.jobs.SCH, "hp", 70000.6);
    component.setStat(ann.jobs.WHM, "hp", null);

    expect(component.memberJobs(ann)).toEqual(["SCH", "WHM"]);
    expect(ann.jobs.SCH.stats).toEqual({ hp: 70000 });
    expect(ann.jobs.WHM.stats).toEqual({});
    expect(component.jobsToAdd(ann).some((o) => o.name === "SCH")).toBe(false);

    component.removeMemberJob(parties.parties[0], ann, "SCH");
    expect(parties.parties[0].members[0].mainJob).toBe("WHM");
  });

  it("asks tenacity of tanks only, and shows the role's value in an empty field", () => {
    const component = create();
    expect(component.fields("WAR").map((f) => f.key)).toContain("tenacity");
    expect(component.fields("WHM").map((f) => f.key)).not.toContain("tenacity");
    expect(component.placeholder("WAR", "tenacity")).toBe("615");
    expect(component.placeholder("WHM", "tenacity")).toBe("dialog.character.notSet");
  });

  it("keeps no empty server", () => {
    const component = create();
    const ann = parties.parties[0].members[0];
    component.setServer(ann, " Raiden ");
    expect(ann.server).toBe("Raiden");
    component.setServer(ann, " ");
    expect("server" in ann).toBe(false);
  });

  // new fields on every check rebuilt the inputs, each of which asked for another check: the page froze
  it("gives a job the same fields every time", () => {
    const component = create();
    expect(component.fields("WHM")).toBe(component.fields("WHM"));
    expect(component.fields("WHM")[0]).toBe(component.fields("WHM")[0]);
  });
});
