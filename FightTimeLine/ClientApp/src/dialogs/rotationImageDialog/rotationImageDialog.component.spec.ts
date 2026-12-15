import { TestBed } from "@angular/core/testing";
import { provideTranslateService } from "@ngx-translate/core";
import { NZ_MODAL_DATA, NzModalRef } from "ng-zorro-antd/modal";
import { loadRotationJob } from "../../core/Rotation/jobs";
import { RotationDoc, RotationJob } from "../../core/Rotation/model";
import { simulate } from "../../core/Rotation/simulate";
import { exampleOf, rotationOf, DRK } from "../../core/Rotation/testing";
import { canCopyImage, download, renderPng } from "../../helpers/pngImage";
import { LocalStorageService } from "../../services/LocalStorageService";
import { ScreenNotificationsService } from "../../services/ScreenNotificationsService";
import { DARK_COLORS, LIGHT_COLORS } from "./openerChart.component";
import { choicesToKeep, defaultTitle, imageFileName, readChoices, ROTATION_IMAGE_KEY } from "./rotationImage.model";
import { RotationImageData, RotationImageDialogComponent } from "./rotationImageDialog.component";

jest.mock("../../helpers/pngImage", () => ({
  ...jest.requireActual("../../helpers/pngImage"),
  renderPng: jest.fn(),
  download: jest.fn(),
  canCopyImage: jest.fn(() => false),
  copyImage: jest.fn(() => Promise.resolve()),
}));

const mocked = {
  renderPng: renderPng as jest.Mock,
  download: download as jest.Mock,
  canCopyImage: canCopyImage as jest.Mock,
};

describe("RotationImageDialogComponent", () => {
  let mch: RotationJob;
  let notification: { success: jest.Mock; error: jest.Mock };
  let modalRef: { close: jest.Mock; updateConfig: jest.Mock };

  beforeAll(async () => {
    mch = await loadRotationJob("MCH");
  });

  beforeEach(() => {
    localStorage.clear();
    mocked.renderPng.mockReset();
    mocked.download.mockReset();
    mocked.canCopyImage.mockReturnValue(false);
    notification = { success: jest.fn(), error: jest.fn() };
    modalRef = { close: jest.fn(), updateConfig: jest.fn() };
  });

  const dataOf = (job: RotationJob, doc: RotationDoc): RotationImageData => ({
    job, doc, result: simulate(job, doc), lang: "en", jobIcon: "/assets/images/jobs/Machinist.png", jobName: "Machinist",
  });

  /** The dialog drawn, on the Machinist's Standard Opener unless told otherwise. */
  function open(data: RotationImageData = dataOf(mch, exampleOf(mch, 0))) {
    TestBed.configureTestingModule({
      imports: [RotationImageDialogComponent],
      providers: [
        provideTranslateService(),
        { provide: NzModalRef, useValue: modalRef },
        { provide: NZ_MODAL_DATA, useValue: data },
        { provide: ScreenNotificationsService, useValue: notification },
        LocalStorageService,
      ],
    });
    const fixture = TestBed.createComponent(RotationImageDialogComponent);
    fixture.detectChanges();
    const dialog = fixture.componentInstance;
    const root = (): HTMLElement => fixture.nativeElement;
    const image = (): HTMLElement => root().querySelector(".oc");
    /** Clicks a control of the dialog, as the user does: the dialog is drawn again. */
    const click = (selector: string, text?: string) => {
      const found = [...root().querySelectorAll<HTMLElement>(selector)].filter((e) => text === undefined || e.textContent.includes(text));
      expect(found.length).toBe(1);
      found[0].click();
      fixture.detectChanges();
    };
    /** Types a number of GCDs. */
    const typeGcds = (value: string): HTMLInputElement => {
      const input = root().querySelector<HTMLInputElement>(".ri-number");
      input.value = value;
      input.dispatchEvent(new Event("change"));
      fixture.detectChanges();
      return input;
    };
    /** Types the size of the GCDs' or the oGCDs' icons. */
    const typeSize = (kind: "gcd" | "weave", value: string): HTMLInputElement => {
      const input = root().querySelector<HTMLInputElement>(kind === "gcd" ? ".ri-gcd-size" : ".ri-weave-size");
      input.value = value;
      input.dispatchEvent(new Event("change"));
      fixture.detectChanges();
      return input;
    };
    /** Lets the icons of the image load. */
    const iconsLoad = () => image().querySelectorAll("img").forEach((img) => img.dispatchEvent(new Event("load")));
    return { fixture, dialog, root, image, click, typeGcds, typeSize, iconsLoad };
  }

  afterEach(() => TestBed.resetTestingModule());

  it("draws the opener of a real job: its title, the GCDs, the names and the lines of its statuses", () => {
    const { dialog, image } = open();
    expect(dialog.title).toBe("Standard Opener (AA)");
    expect(dialog.gcds).toBe(15);
    expect(dialog.maxGcds).toBe(15);
    const img = image();
    expect(img.querySelector(".oc-title").textContent).toBe("Standard Opener (AA)");
    expect(img.querySelector(".oc-sub").textContent).toContain("rotation.image.subtitle");
    expect(img.querySelectorAll(".oc-icon.gcd").length).toBe(15);
    expect(img.querySelectorAll(".oc-number").length).toBe(15);
    expect(img.querySelectorAll(".oc-time").length).toBe(2);
    expect([...img.querySelectorAll(".oc-name")].map((n) => n.textContent)).toContain("Air Anchor");
    expect([...img.querySelectorAll(".oc-bar-name")].map((n) => n.textContent)).toEqual(expect.arrayContaining(["Wildfire"]));
    expect(img.querySelectorAll(".oc-bar").length).toBe(dialog.chart.bars.length);
    // the site, never another's
    expect(img.querySelector("rotation-mark")).not.toBeNull();
    expect(img.querySelector(".oc-site").textContent).toBe("Fight Time Line");
    expect(img.textContent).not.toContain("Balance");
    // its size is the image's
    expect(img.style.width).toBe(`${dialog.chart.width}px`);
  });

  it("lists the statuses drawn in the part shown, and switching one off takes its line away", () => {
    const { dialog, image, click } = open();
    expect(dialog.buffRows.map((r) => [r.buff.status.id, r.on])).toEqual([["overheated", true], ["wildfire", true], ["queen", true]]);
    // the potion and the rest under "More statuses", off
    expect(dialog.moreRows.map((r) => r.buff.status.id)).toContain("medicated");
    expect(dialog.moreRows.every((r) => !r.on)).toBe(true);
    click(".ri-buff-list .tp-switch-row", "Wildfire");
    expect(dialog.chart.bars.some((b) => b.statusId === "wildfire")).toBe(false);
    expect([...image().querySelectorAll(".oc-bar-name")].map((n) => n.textContent)).not.toContain("Wildfire");
    expect(readChoices(JSON.parse(localStorage.getItem(ROTATION_IMAGE_KEY))).buffs).toEqual({ MCH: { wildfire: false } });
    // and on again: nothing is kept that is the default
    click(".ri-buff-list .tp-switch-row", "Wildfire");
    expect(dialog.chart.bars.some((b) => b.statusId === "wildfire")).toBe(true);
    expect([...image().querySelectorAll(".oc-bar-name")].map((n) => n.textContent)).toContain("Wildfire");
    expect(JSON.parse(localStorage.getItem(ROTATION_IMAGE_KEY))).toEqual({});
  });

  it("says when the job has no status of its own in the part drawn", () => {
    // Air Anchor alone
    const { dialog, root } = open(dataOf(mch, rotationOf(mch, [16500])));
    expect(dialog.buffRows).toEqual([]);
    expect(dialog.moreRows).toEqual([]);
    expect(root().textContent).toContain("rotation.image.noBuffs");
    expect(root().querySelector(".ri-more")).toBeNull();
  });

  it("lists a party buff the job gives under More statuses, off, and draws its line once switched on", async () => {
    const brd = await loadRotationJob("BRD");
    const { dialog, root, image, click } = open(dataOf(brd, exampleOf(brd, 1)));
    expect(dialog.buffRows.map((r) => r.buff.status.id)).not.toContain("battleVoice");
    const voice = dialog.moreRows.find((r) => r.buff.status.id === "battleVoice");
    expect(voice.on).toBe(false);
    expect(dialog.chart.bars.some((b) => b.statusId === "battleVoice")).toBe(false);
    // under its own heading, after the statuses drawn at first
    const more = root().querySelector(".ri-more");
    expect(more.textContent).toContain("rotation.image.moreBuffs");
    const switches = [...root().querySelectorAll<HTMLElement>(".ri-more-list .tp-switch-row")].map((e) => e.textContent);
    expect(switches.some((text) => text.includes("Battle Voice"))).toBe(true);
    expect(root().querySelector(".ri-buff-scroll.custom-scroll")).not.toBeNull();

    click(".ri-more-list .tp-switch-row", "Battle Voice");
    expect(dialog.moreRows.find((r) => r.buff.status.id === "battleVoice").on).toBe(true);
    expect(dialog.chart.bars.some((b) => b.statusId === "battleVoice")).toBe(true);
    expect([...image().querySelectorAll(".oc-bar-name")].map((n) => n.textContent)).toContain("Battle Voice");
    expect(readChoices(JSON.parse(localStorage.getItem(ROTATION_IMAGE_KEY))).buffs).toEqual({ BRD: { battleVoice: true } });
    TestBed.resetTestingModule();
    // kept for next time
    const again = open(dataOf(brd, exampleOf(brd, 1)));
    expect(again.dialog.chart.bars.some((b) => b.statusId === "battleVoice")).toBe(true);
    expect(again.dialog.moreRows.find((r) => r.buff.status.id === "battleVoice").on).toBe(true);
  });

  it("keeps the GCDs between one and those placed, and draws as many", () => {
    const { dialog, image, typeGcds } = open();
    typeGcds("7");
    expect(dialog.gcds).toBe(7);
    expect(image().querySelectorAll(".oc-icon.gcd").length).toBe(7);
    expect(typeGcds("99").value).toBe("15");
    expect(dialog.gcds).toBe(15);
    expect(image().querySelectorAll(".oc-icon.gcd").length).toBe(15);
    typeGcds("0");
    expect(dialog.gcds).toBe(1);
    expect(image().querySelectorAll(".oc-icon.gcd").length).toBe(1);
    typeGcds("x");
    expect(dialog.gcds).toBe(1);
    // the GCDs are not kept
    expect(localStorage.getItem(ROTATION_IMAGE_KEY)).toBeNull();
  });

  it("draws the icons at the sizes typed, an oGCD never larger than a GCD, and keeps them", () => {
    const { dialog, image, typeSize } = open();
    const icon = (selector: string) => image().querySelector<HTMLElement>(selector);
    expect(icon(".oc-icon.gcd").style.width).toBe("48px");
    expect(icon(".oc-icon:not(.gcd)").style.width).toBe("32px");
    typeSize("gcd", "56");
    typeSize("weave", "40");
    expect(icon(".oc-icon.gcd").style.width).toBe("56px");
    expect(icon(".oc-icon:not(.gcd)").style.width).toBe("40px");
    expect(JSON.parse(localStorage.getItem(ROTATION_IMAGE_KEY))).toEqual({ gcdSize: 56, weaveSize: 40 });
    // a GCD smaller than the oGCDs takes them down with it; out of bounds is the bound
    expect(typeSize("gcd", "36").value).toBe("36");
    expect(dialog.choices.weaveSize).toBe(36);
    expect(typeSize("weave", "80").value).toBe("36");
    expect(typeSize("gcd", "999").value).toBe("72");
    expect(typeSize("weave", "2").value).toBe("20");
    expect(icon(".oc-icon:not(.gcd)").style.width).toBe("20px");
    TestBed.resetTestingModule();
    // read back next time
    const again = open();
    expect(again.dialog.choices.gcdSize).toBe(72);
    expect(again.dialog.choices.weaveSize).toBe(20);
    expect(again.root().querySelector<HTMLInputElement>(".ri-gcd-size").value).toBe("72");
  });

  it("writes no names with Names off", () => {
    const { dialog, image, click } = open();
    const height = dialog.chart.height;
    expect(image().querySelectorAll(".oc-name").length).toBe(dialog.chart.steps.length);
    click(".ri-row .tp-switch-row", "rotation.image.names");
    expect(image().querySelectorAll(".oc-name").length).toBe(0);
    expect(dialog.chart.height).toBeLessThan(height);
    expect(JSON.parse(localStorage.getItem(ROTATION_IMAGE_KEY))).toEqual({ names: false });
  });

  it("is dark at first, light when switched, whatever the app's theme", () => {
    const { dialog, image, click } = open();
    expect(dialog.dark).toBe(true);
    expect(image().style.background).toBe("rgb(18, 18, 18)");
    expect(dialog.background).toBe(DARK_COLORS.background);
    click(".tp-seg-item", "rotation.image.light");
    expect(image().style.background).toBe("rgb(255, 255, 255)");
    expect(dialog.background).toBe(LIGHT_COLORS.background);
    expect(JSON.parse(localStorage.getItem(ROTATION_IMAGE_KEY))).toEqual({ dark: false });
  });

  it("opens with the choices kept, and the defaults for a value that is broken", () => {
    localStorage.setItem(ROTATION_IMAGE_KEY, JSON.stringify({ dark: false, names: false, buffs: { MCH: { medicated: true } } }));
    const { dialog } = open();
    expect(dialog.dark).toBe(false);
    expect(dialog.names).toBe(false);
    expect(dialog.chart.bars.some((b) => b.statusId === "medicated")).toBe(true);
    TestBed.resetTestingModule();

    localStorage.setItem(ROTATION_IMAGE_KEY, "{broken");
    const again = open().dialog;
    expect(again.dark).toBe(true);
    expect(again.names).toBe(true);
    expect(again.moreRows.find((r) => r.buff.status.id === "medicated").on).toBe(false);
  });

  it("downloads the image, drawn at twice the size on its own background, under its title", async () => {
    const png = new Blob(["png"], { type: "image/png" });
    mocked.renderPng.mockResolvedValue(png);
    const { dialog, image, iconsLoad } = open();
    const saving = dialog.save();
    expect(dialog.busy).toBe(true);
    // it waits for the icons
    await Promise.resolve();
    expect(mocked.renderPng).not.toHaveBeenCalled();
    iconsLoad();
    await saving;
    expect(mocked.renderPng).toHaveBeenCalledWith(image(), { background: DARK_COLORS.background, pixelRatio: 2 });
    expect(mocked.download).toHaveBeenCalledWith(png, "Standard Opener AA.MCH.png");
    expect(dialog.busy).toBe(false);

    mocked.renderPng.mockRejectedValue(new Error("no"));
    jest.spyOn(console, "error").mockImplementation(() => undefined);
    const failing = dialog.save();
    iconsLoad();
    await failing;
    expect(notification.error).toHaveBeenCalledWith("rotation.image.failed");
  });

  /** The buttons of the dialog's footer, which ng-zorro draws in the modal's own footer. */
  function footer(fixture: ReturnType<typeof open>["fixture"]): HTMLElement {
    const template = modalRef.updateConfig.mock.calls[0][0].nzFooter;
    const view = template.createEmbeddedView(fixture.componentInstance);
    view.detectChanges();
    const element = document.createElement("div");
    view.rootNodes.forEach((n: Node) => element.appendChild(n));
    return element;
  }

  it("offers Copy image only where the clipboard can take pictures", () => {
    const without = open();
    expect(without.dialog.canCopy).toBe(false);
    expect(footer(without.fixture).querySelector(".ri-copy")).toBeNull();
    expect(footer(without.fixture).querySelector(".ri-save")).not.toBeNull();
    TestBed.resetTestingModule();
    modalRef.updateConfig.mockClear();

    mocked.canCopyImage.mockReturnValue(true);
    const withClipboard = open();
    expect(withClipboard.dialog.canCopy).toBe(true);
    expect(footer(withClipboard.fixture).querySelector(".ri-copy")).not.toBeNull();
  });
});

describe("the choices and names of the opener image", () => {
  let mch: RotationJob;
  let drk: RotationJob;
  beforeAll(async () => {
    [mch, drk] = await Promise.all([loadRotationJob("MCH"), loadRotationJob("DRK")]);
  });

  it("reads what is kept, and nothing that is not what it should be", () => {
    const defaults = { dark: true, names: true, gcdSize: 48, weaveSize: 32, buffs: {} };
    expect(readChoices(undefined)).toEqual(defaults);
    expect(readChoices("x")).toEqual(defaults);
    expect(readChoices({ dark: "no", names: 1, buffs: [], gcdSize: "56", weaveSize: 9 })).toEqual(defaults);
    expect(readChoices({ gcdSize: 100, weaveSize: 30.5 })).toEqual(defaults);
    expect(readChoices({ buffs: { MCH: { wildfire: false, overheated: "off" }, DRK: 3 } })).toEqual({
      ...defaults, buffs: { MCH: { wildfire: false } },
    });
    // an oGCD never larger than a GCD
    expect(readChoices({ gcdSize: 36, weaveSize: 52 })).toEqual({ ...defaults, gcdSize: 36, weaveSize: 36 });
    expect(choicesToKeep({ ...defaults, buffs: { MCH: {} } })).toEqual({});
    expect(choicesToKeep({ ...defaults, weaveSize: 40 })).toEqual({ weaveSize: 40 });
  });

  it("starts the title from the rotation's name, else the name of the opener it is", () => {
    expect(defaultTitle(mch, { ...exampleOf(mch, 1), name: "Mine" })).toBe("Mine");
    expect(defaultTitle(mch, exampleOf(mch, 1))).toBe("Alternative Opener (Static to Even Minute Bursts)");
    // changed, it is no longer that opener; an opener without a name gives none
    const changed = exampleOf(mch, 0);
    changed.steps = changed.steps.slice(1);
    expect(defaultTitle(mch, changed)).toBe("");
    expect(defaultTitle(drk, exampleOf(drk))).toBe("");
    expect(defaultTitle(drk, rotationOf(drk, [DRK.hardSlash]))).toBe("");
  });

  it("names the file after the title, or the job, cleaned as a rotation's file is", () => {
    expect(imageFileName("Standard Opener (AA)", "MCH")).toBe("Standard Opener AA.MCH.png");
    expect(imageFileName("", "MCH")).toBe("MCH.MCH.png");
    expect(imageFileName("///", "DRK")).toBe("DRK.DRK.png");
    expect(imageFileName("開幕 2.49", "BRD")).toBe("開幕 249.BRD.png");
  });
});
