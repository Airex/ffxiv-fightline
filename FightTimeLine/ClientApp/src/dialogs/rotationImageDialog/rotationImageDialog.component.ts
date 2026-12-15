import { ChangeDetectionStrategy, ChangeDetectorRef, Component, Inject, ViewChild } from "@angular/core";
import { TranslatePipe, TranslateService } from "@ngx-translate/core";
import { NZ_MODAL_DATA, NzModalFooterDirective, NzModalRef } from "ng-zorro-antd/modal";
import { NzButtonComponent } from "ng-zorro-antd/button";
import { NzWaveDirective } from "ng-zorro-antd/core/wave";
import { ɵNzTransitionPatchDirective } from "ng-zorro-antd/core/transition-patch";
import type { Translation } from "../../core/Models";
import { gcdTime } from "../../core/Rotation/formulas";
import { MAX_NAME } from "../../core/Rotation/library";
import { RotationDoc, RotationJob } from "../../core/Rotation/model";
import { SimResult } from "../../core/Rotation/simulate";
import { CustomScrollDirective } from "../../helpers/customScroll.directive";
import { canCopyImage, copyImage, download, renderPng } from "../../helpers/pngImage";
import {
  defaultGcds, gcdsPlaced, GCD_SIZES, iconSizes, ImageBuff, imageBuffs, MAX_IMAGE_GCDS, OpenerChart, openerChart, WEAVE_SIZES,
} from "../../pages/rotation/image/openerChart";
import { LocalStorageService } from "../../services/LocalStorageService";
import { ScreenNotificationsService } from "../../services/ScreenNotificationsService";
import { DARK_COLORS, LIGHT_COLORS, OpenerChartComponent } from "./openerChart.component";
import {
  buffOn, choicesToKeep, defaultTitle, ImageChoices, imageFileName, readChoices, ROTATION_IMAGE_KEY, withBuff,
} from "./rotationImage.model";

/** What the opener image is made of: the rotation as the page plays it. */
export interface RotationImageData {
  job: RotationJob;
  doc: RotationDoc;
  result: SimResult;
  /** The page's language. */
  lang: string;
  /** The job's icon, and its name in the page's language. */
  jobIcon?: string;
  jobName: string;
}

/** A status the image can draw, with its switch. */
interface BuffRow {
  buff: ImageBuff;
  name: string;
  on: boolean;
}

/** The longest an image is waited for to have its icons, in ms: a missing one is drawn as nothing. */
const ICON_WAIT = 5000;

/** Resolves once every picture in the element has loaded, or failed to. */
function iconsLoaded(element: HTMLElement): Promise<void> {
  const pending = [...element.querySelectorAll("img")].filter((img) => !img.complete);
  const each = pending.map(
    (img) =>
      new Promise<void>((resolve) => {
        img.addEventListener("load", () => resolve(), { once: true });
        img.addEventListener("error", () => resolve(), { once: true });
      })
  );
  return Promise.race([Promise.all(each).then(() => undefined), new Promise<void>((resolve) => setTimeout(resolve, ICON_WAIT))]);
}

/**
 * The opener image of a rotation: its order of abilities as a PNG, in the manner of the opener
 * charts players share, made in the browser. The title, the GCDs drawn, the names, the colours
 * and the statuses drawn can be changed; all but the title and the GCDs are kept for next time.
 */
@Component({
  selector: "rotationImageDialog",
  templateUrl: "./rotationImageDialog.component.html",
  styleUrls: ["../../pages/fightline/toolbar-panel.css", "./rotationImageDialog.component.css"],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    OpenerChartComponent, TranslatePipe, NzButtonComponent, NzWaveDirective, ɵNzTransitionPatchDirective, NzModalFooterDirective,
    CustomScrollDirective,
  ],
})
export class RotationImageDialogComponent {
  @ViewChild(OpenerChartComponent) chartView?: OpenerChartComponent;

  readonly maxTitle = MAX_NAME;
  readonly canCopy = canCopyImage();
  readonly host = globalThis.location?.host ?? "";
  readonly gcdSizes = GCD_SIZES;
  readonly weaveSizes = WEAVE_SIZES;

  title: string;
  gcds: number;
  /** The most GCDs the image can draw: those placed, at most 60. */
  readonly maxGcds: number;
  choices: ImageChoices;
  chart!: OpenerChart;
  /** The statuses with a use in the part drawn, in the job's order: those drawn by default, then the rest ("More statuses"). */
  buffRows: BuffRow[] = [];
  moreRows: BuffRow[] = [];
  /** A picture is being made. */
  busy = false;

  private readonly buffs: ImageBuff[];

  constructor(
    private dialogRef: NzModalRef<RotationImageDialogComponent, void>,
    @Inject(NZ_MODAL_DATA) public data: RotationImageData,
    private storage: LocalStorageService,
    private translate: TranslateService,
    private notification: ScreenNotificationsService,
    // the modal container is OnPush: what changes after a picture is made is drawn once marked
    private cdr: ChangeDetectorRef
  ) {
    const { job, doc, result } = data;
    this.choices = readChoices(storage.getObject<unknown>(ROTATION_IMAGE_KEY));
    this.buffs = imageBuffs(job);
    this.title = defaultTitle(job, doc) || translate.instant("rotation.image.opener");
    this.maxGcds = Math.max(1, Math.min(MAX_IMAGE_GCDS, gcdsPlaced(result)));
    this.gcds = this.clampGcds(defaultGcds(job, result, doc));
    this.redraw();
  }

  get dark(): boolean {
    return this.choices.dark;
  }

  get names(): boolean {
    return this.choices.names;
  }

  get lang(): string {
    return this.data.lang;
  }

  /** "Machinist · Level 100 · GCD 2.50", in the page's language. */
  get subtitle(): string {
    const { job, doc } = this.data;
    const gcd = gcdTime(2.5, doc.settings.stats.speed, job.def.haste || 0).toFixed(2);
    return this.translate.instant("rotation.image.subtitle", { job: this.data.jobName, level: 100, gcd });
  }

  get pullLabel(): string {
    return this.translate.instant("rotation.track.pull");
  }

  /** The background of the image, as its colours have it. */
  get background(): string {
    return (this.dark ? DARK_COLORS : LIGHT_COLORS).background;
  }

  /** Abilities that cannot be used, left out of what is drawn. */
  get left(): number {
    return this.chart.left;
  }

  private clampGcds(value: number): number {
    return Math.max(1, Math.min(this.maxGcds, Math.round(value) || 1));
  }

  /** Works out the image again, from the choices as they are now. */
  private redraw(): void {
    const { job, doc, result } = this.data;
    const on = new Set(this.buffs.filter((b) => buffOn(this.choices, job.job, b)).map((b) => b.status.id));
    this.chart = openerChart(job, result, doc, {
      gcds: this.gcds, names: this.names, buffs: on, gcdSize: this.choices.gcdSize, weaveSize: this.choices.weaveSize,
    });
    const shown = new Set(this.chart.buffsInRange);
    const rows = this.buffs
      .filter((b) => shown.has(b.status.id))
      .map((buff) => ({ buff, name: this.name(buff.status.name), on: on.has(buff.status.id) }));
    this.buffRows = rows.filter((row) => row.buff.on);
    this.moreRows = rows.filter((row) => !row.buff.on);
  }

  private name(translation: Translation): string {
    return translation[this.lang as keyof Translation] || translation.en;
  }

  private keep(choices: ImageChoices): void {
    this.choices = choices;
    this.storage.setObject(ROTATION_IMAGE_KEY, choicesToKeep(choices));
    this.redraw();
  }

  setTitle(event: Event): void {
    this.title = (event.target as HTMLInputElement).value.slice(0, MAX_NAME);
  }

  setGcds(event: Event): void {
    const input = event.target as HTMLInputElement;
    this.gcds = this.clampGcds(Number(input.value));
    // what was typed out of range shows as what is drawn
    input.value = String(this.gcds);
    this.redraw();
  }

  /** The largest an oGCD's icon can be: a GCD's. */
  get weaveMax(): number {
    return Math.min(WEAVE_SIZES.max, this.choices.gcdSize);
  }

  /** The size of the GCDs' icons, or of the oGCDs': within their bounds, an oGCD's never larger than a GCD's. */
  setIconSize(kind: "gcd" | "weave", event: Event): void {
    const input = event.target as HTMLInputElement;
    const value = Number(input.value);
    const { gcdSize, weaveSize } = this.choices;
    const sizes = kind === "gcd" ? iconSizes(value, weaveSize) : iconSizes(gcdSize, value);
    // what was typed out of range shows as what is drawn
    input.value = String(kind === "gcd" ? sizes.gcd : sizes.weave);
    this.keep({ ...this.choices, gcdSize: sizes.gcd, weaveSize: sizes.weave });
  }

  toggleNames(): void {
    this.keep({ ...this.choices, names: !this.names });
  }

  setDark(dark: boolean): void {
    if (dark !== this.dark) {
      this.keep({ ...this.choices, dark });
    }
  }

  toggleBuff(row: BuffRow): void {
    this.keep(withBuff(this.choices, this.data.job.job, row.buff, !row.on));
  }

  /** The file the image is saved as. */
  get fileName(): string {
    return imageFileName(this.title.trim(), this.data.job.job);
  }

  /** The image as a PNG, once its icons are there. */
  private async makeImage(): Promise<Blob> {
    const element = this.chartView?.root.nativeElement;
    if (!element || this.busy) {
      throw new Error("The opener image is being made.");
    }
    this.busy = true;
    this.cdr.markForCheck();
    try {
      await iconsLoaded(element);
      return await renderPng(element, { background: this.background, pixelRatio: 2 });
    } finally {
      this.busy = false;
      this.cdr.markForCheck();
    }
  }

  async save(): Promise<void> {
    const fileName = this.fileName;
    try {
      download(await this.makeImage(), fileName);
    } catch (error) {
      this.failed(error);
    }
  }

  async copy(): Promise<void> {
    // the clipboard is written to in the click: the picture follows when it is made
    try {
      await copyImage(this.makeImage());
      this.notification.success(this.translate.instant("rotation.image.copied"));
    } catch (error) {
      this.failed(error);
    }
    this.cdr.markForCheck();
  }

  private failed(error: unknown): void {
    console.error(error);
    this.notification.error(this.translate.instant("rotation.image.failed"));
    this.cdr.markForCheck();
  }

  close(): void {
    this.dialogRef.close();
  }
}
