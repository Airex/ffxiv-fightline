import { AfterViewInit, ChangeDetectionStrategy, Component, ElementRef, NgZone, OnDestroy, ViewChild } from "@angular/core";
import { Flake, flakeAlpha, flakeAt, flakeCount, makeFlakes } from "./snow.model";

/** The colour is looked up again this often: the theme can change under the snow. */
const COLOUR_MS = 1000;

/**
 * Decorative: snow that falls behind the content of the element it is put in, which scrolls while
 * the snow stays. Its colour is the element's `--snow`. The page shows it in winter only, and not
 * to who asked for less motion.
 */
@Component({
  selector: "home-snow",
  template: `<canvas #canvas></canvas>`,
  styles: [`
    /* no height of its own, and in sight wherever the page is scrolled to */
    :host { display: block; position: sticky; top: 0; height: 0; pointer-events: none; color: var(--snow, #ffffff); }
    canvas { position: absolute; top: 0; left: 0; }
  `],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { "aria-hidden": "true" },
})
export class SnowComponent implements AfterViewInit, OnDestroy {

  @ViewChild("canvas", { static: true }) canvas: ElementRef<HTMLCanvasElement>;

  private context: CanvasRenderingContext2D | null = null;
  private flakes: Flake[] = [];
  private width = 0;
  private height = 0;
  private colourAt = -Infinity;
  private frame: number | null = null;
  private room: ResizeObserver | null = null;
  private readonly onVisibility = () => (document.hidden ? this.stop() : this.start());

  constructor(private host: ElementRef<HTMLElement>, private zone: NgZone) { }

  ngAfterViewInit(): void {
    const around = this.host.nativeElement.parentElement;
    this.context = this.canvas.nativeElement.getContext("2d");
    if (!this.context || !around || typeof ResizeObserver !== "function") {
      return;
    }
    // nothing of the app changes with it
    this.zone.runOutsideAngular(() => {
      this.room = new ResizeObserver(() => this.fit(around.clientWidth, around.clientHeight));
      this.room.observe(around);
      document.addEventListener("visibilitychange", this.onVisibility);
      this.start();
    });
  }

  ngOnDestroy(): void {
    this.room?.disconnect();
    document.removeEventListener("visibilitychange", this.onVisibility);
    this.stop();
  }

  private fit(width: number, height: number): void {
    const canvas = this.canvas.nativeElement;
    const ratio = window.devicePixelRatio || 1;
    this.width = width;
    this.height = height;
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
    canvas.style.width = width + "px";
    canvas.style.height = height + "px";
    // a new size clears the canvas and what was set on it
    this.context.setTransform(ratio, 0, 0, ratio, 0, 0);
    this.colourAt = -Infinity;
    if (this.flakes.length !== flakeCount(width)) {
      this.flakes = makeFlakes(flakeCount(width));
    }
  }

  private start(): void {
    if (this.frame === null && !document.hidden) {
      this.frame = requestAnimationFrame(this.draw);
    }
  }

  private stop(): void {
    if (this.frame !== null) {
      cancelAnimationFrame(this.frame);
      this.frame = null;
    }
  }

  private readonly draw = (time: number) => {
    const context = this.context;
    if (time - this.colourAt >= COLOUR_MS) {
      this.colourAt = time;
      context.fillStyle = getComputedStyle(this.host.nativeElement).color;
    }
    context.clearRect(0, 0, this.width, this.height);
    for (const flake of this.flakes) {
      const { x, y } = flakeAt(flake, time, this.width, this.height);
      context.globalAlpha = flakeAlpha(flake);
      context.beginPath();
      context.arc(x, y, flake.radius, 0, Math.PI * 2);
      context.fill();
    }
    this.frame = requestAnimationFrame(this.draw);
  };
}
