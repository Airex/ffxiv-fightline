import { TestBed } from "@angular/core/testing";
import { provideRouter } from "@angular/router";
import { provideTranslateService } from "@ngx-translate/core";
import { NzIconService } from "ng-zorro-antd/icon";
import { of } from "rxjs";
import { IJob, Role } from "../../../core/Models";
import { ROTATIONS_KEY } from "../../../core/Rotation/library";
import { gameServiceToken } from "../../../services/game.service-provider";
import { LocalStorageService } from "../../../services/LocalStorageService";
import { RotationPanelComponent } from "./rotationPanel.component";

function job(name: string, role: Role, icon = `/assets/${name}.png`): IJob {
  return { name, fullName: name + " full", fullNameTranslation: { en: name + " full", de: name + " voll" }, role, icon } as unknown as IJob;
}

const JOBS: IJob[] = [
  job("WHM", Role.Healer), job("PLD", Role.Tank), job("WAR", Role.Tank), job("DRK", Role.Tank), job("GNB", Role.Tank),
  job("MNK", Role.Melee), job("DRG", Role.Melee), job("NIN", Role.Melee), job("SAM", Role.Melee), job("RPR", Role.Melee),
  job("VPR", Role.Melee), job("BRD", Role.Range), job("MCH", Role.Range), job("DNC", Role.Range), job("BLM", Role.Caster),
];

const HOUR = 3600 * 1000;

/** The panel built by hand, with a job registry, a language and a storage a test can set. */
function build(stored: unknown, lang = { current: "en" }) {
  const getJobs = jest.fn(() => JOBS);
  const gameService = { jobRegistry: { getJobs, getJob: (name: string) => JOBS.find(j => j.name === name) } } as never;
  const translate = {
    getCurrentLang: () => lang.current,
    instant: (key: string) => `${key}:${lang.current}`,
  } as never;
  const storage = { getObject: (key: string) => (key === ROTATIONS_KEY ? stored : null) } as never;
  const panel = new RotationPanelComponent(gameService, translate, storage);
  panel.ngOnInit();
  return { panel, getJobs, lang };
}

const entry = (id: string, jobName: string, modified: number, name = "") => ({ id, name, job: jobName, modified, doc: { steps: [] } });

describe("RotationPanelComponent", () => {
  it("offers the planner's jobs by role, from the site's registry", () => {
    const { panel } = build(undefined);
    // (the registry of this test has one healer and one caster of the planner's)
    expect(panel.groups().map(g => g.role)).toEqual([Role.Tank, Role.Healer, Role.Melee, Role.Range, Role.Caster]);
    expect(panel.groups().map(g => g.jobs.length)).toEqual([4, 1, 6, 3, 1]);
    expect(panel.groups()[0].jobs[0]).toEqual({ job: "PLD", name: "PLD full", icon: "/assets/PLD.png", role: Role.Tank });
  });

  it("lists the rotations saved last, newest first, and none for an empty storage", () => {
    const now = Date.now();
    const stored = {
      version: 1,
      items: [
        entry("old", "WAR", now - 48 * HOUR, "Old one"),
        entry("new", "DRK", now - HOUR, "New one"),
        entry("mid", "PLD", now - 5 * HOUR, "Mid one"),
        entry("older", "PLD", now - 72 * HOUR, "Older one"),
        entry("other", "XYZ", now, "Of a job the planner does not know"),
      ],
    };
    const { panel } = build(stored);
    expect(panel.recent.map(r => r.id)).toEqual(["new", "mid", "old"]);
    expect(panel.iconOf(panel.recent[0])).toBe("/assets/DRK.png");
    expect(panel.ago(panel.recent[0])).toBe("1 hour ago");
    expect(panel.hintOf(panel.recent[0])).toBe("New one · 1 hour ago");

    expect(build(undefined).panel.recent).toEqual([]);
    expect(build({ version: 1, items: [] }).panel.recent).toEqual([]);
  });

  it("calls an unnamed rotation as the planner does, and gives no time when it is not known", () => {
    const { panel } = build({ version: 1, items: [entry("a", "WAR", 0), entry("b", "PLD", 0, "Named")] });
    const [first, second] = panel.recent;
    expect(panel.nameOf(first)).toBe("rotation.untitled:en");
    expect(panel.nameOf(second)).toBe("Named");
    expect(panel.ago(first)).toBe("");
    expect(panel.hintOf(first)).toBe("rotation.untitled:en");
  });

  it("names the jobs and the times in the language the page is switched to, making the list once per language", () => {
    const { panel, getJobs, lang } = build({ version: 1, items: [entry("a", "WAR", Date.now() - 2 * HOUR)] });
    expect(panel.groups()[0].jobs[1].name).toBe("WAR full");
    expect(panel.groups()).toBe(panel.groups());
    lang.current = "de";
    expect(panel.groups()[0].jobs[1].name).toBe("WAR voll");
    expect(panel.ago(panel.recent[0])).toBe("vor 2 Stunden");
    expect(panel.nameOf(panel.recent[0])).toBe("rotation.untitled:de");
    lang.current = "en";
    expect(panel.groups()[0].jobs[1].name).toBe("WAR full");
    // made once for English and once for German
    expect(getJobs).toHaveBeenCalledTimes(2);
  });

  /** The panel as it is drawn, with two rotations in the storage. */
  function draw(): HTMLElement {
    TestBed.configureTestingModule({
      imports: [RotationPanelComponent],
      providers: [
        provideRouter([]), provideTranslateService(),
        { provide: NzIconService, useValue: { getRenderedContent: () => of(document.createElementNS("http://www.w3.org/2000/svg", "svg")) } },
        { provide: gameServiceToken, useValue: { jobRegistry: { getJobs: () => JOBS, getJob: (): undefined => undefined } } },
        { provide: LocalStorageService, useValue: { getObject: () => ({ version: 1, items: [entry("a", "WAR", 2, "First"), entry("b", "PLD", 1, "Second")] }) } },
      ],
    });
    const fixture = TestBed.createComponent(RotationPanelComponent);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  it("leads to the published rotations, right after the button that opens the planner", () => {
    const link = draw().querySelector(".rn-open + a");
    expect(link.getAttribute("href")).toBe("/rotations");
    expect(link.textContent).toBe("rotationGallery.title");
  });

  it("draws that link as a button, with an icon, as the one that opens the planner", () => {
    const link = draw().querySelector(".rn-published");
    expect(link.getAttribute("href")).toBe("/rotations");
    expect(link.querySelector("i.anticon.anticon-global")).not.toBeNull();
    expect(link.querySelector(".rn-button-name").textContent).toBe("rotationGallery.title");
    // it has no key: R opens the planner
    expect(link.querySelector("kbd")).toBeNull();
    expect(link.parentElement.querySelector(".rn-open .rn-button-name").textContent).toBe("home.planner.open");
  });

  it("has its jobs in a named group, and the rotations of this browser in one line", () => {
    const panel = draw();
    const jobs = panel.querySelector(".rn-jobs");
    expect(jobs.getAttribute("role")).toBe("group");
    expect(jobs.getAttribute("aria-label")).toBe("home.planner.start");
    expect(jobs.querySelectorAll("a.rn-job")).toHaveLength(15);
    const links = [...panel.querySelectorAll<HTMLAnchorElement>(".rn-recent a")];
    expect(links.map(link => link.getAttribute("href"))).toEqual(["/rotation#open=a", "/rotation#open=b"]);
    expect(links.map(link => link.textContent.trim())).toEqual(["First", "Second"]);
  });
});
