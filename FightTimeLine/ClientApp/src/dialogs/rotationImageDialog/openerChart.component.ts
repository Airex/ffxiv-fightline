import { ChangeDetectionStrategy, Component, ElementRef, EventEmitter, Input, Output, ViewChild } from "@angular/core";
import type { Translation } from "../../core/Models";
import { RotationMarkComponent } from "../../components/rotationMark/rotationMark.component";
import { ChartBar, ChartStep, OpenerChart } from "../../pages/rotation/image/openerChart";

/** The colours of the image, by its own Dark / Light switch: they do not follow the app's theme. */
export interface ChartColors {
  background: string;
  text: string;
  soft: string;
  rail: string;
  railEdge: string;
  line: string;
  /** The planner's violet: the Pull line and its mark. */
  accent: string;
}

export const DARK_COLORS: ChartColors = {
  background: "#121212",
  text: "#f2f2f2",
  soft: "#a0a0a6",
  rail: "#2c2c31",
  railEdge: "#47474f",
  line: "#5c5c64",
  accent: "#a594ff",
};

export const LIGHT_COLORS: ChartColors = {
  background: "#ffffff",
  text: "#1b1b20",
  soft: "#5f616b",
  rail: "#e6e6ec",
  railEdge: "#c9c9d3",
  line: "#a5a7b0",
  accent: "#6d4fd8",
};

/** The colours of the statuses' lines, by their order: mid tones, readable on both backgrounds. */
export const BAR_COLORS = ["#e0823d", "#3fa89e", "#d65c8c", "#8b74e6", "#c49a1f", "#4b8fd6", "#6aa84f", "#d0574b"];

/** The site's name, as the top bar writes it. */
export const SITE_NAME = "Fight Time Line";

/**
 * The opener image as it is drawn and captured: a title over the order of the rotation, with the
 * lines of the job's own statuses under it. It only places what the model of the image gives.
 * The page of a published rotation draws it too, without the title.
 */
@Component({
  selector: "opener-chart",
  templateUrl: "./openerChart.component.html",
  styleUrls: ["./openerChart.component.css"],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RotationMarkComponent],
})
export class OpenerChartComponent {
  @Input({ required: true }) chart!: OpenerChart;
  @Input() dark = true;
  @Input() names = true;
  /** The title over the chart; without it, a chart made without room for one (`OpenerChartOptions.header`). */
  @Input() header = true;
  @Input() lang = "en";
  @Input() title = "";
  @Input() subtitle = "";
  @Input() jobIcon?: string;
  @Input() host = "";
  /** "Pull", in the page's language. */
  @Input() pullLabel = "Pull";
  /** The icons can be tapped, each a button with the name of its ability: for a chart without names on a touch screen. */
  @Input() tappable = false;
  @Output() stepTapped = new EventEmitter<ChartStep>();

  /** The element captured as the PNG. */
  @ViewChild("root", { static: true }) root!: ElementRef<HTMLElement>;

  readonly site = SITE_NAME;

  get colors(): ChartColors {
    return this.dark ? DARK_COLORS : LIGHT_COLORS;
  }

  name(translation: Translation | undefined): string {
    return translation ? translation[this.lang as keyof Translation] || translation.en : "";
  }

  barColor(bar: ChartBar): string {
    return BAR_COLORS[bar.color % BAR_COLORS.length];
  }

  /** The line of a status: down from under the rail, along, and up at its end; an arrow when it lasts on. */
  barPath(bar: ChartBar): string {
    const end = bar.arrow ? "" : ` V ${bar.y - 8}`;
    return `M ${bar.x1} ${bar.top} V ${bar.y} H ${bar.x2}${end}`;
  }

  arrowPath(bar: ChartBar): string {
    return `M ${bar.x2 - 8} ${bar.y - 4.5} L ${bar.x2} ${bar.y} L ${bar.x2 - 8} ${bar.y + 4.5}`;
  }
}
