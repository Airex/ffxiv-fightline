import { previewIconUrl, RotationPreview } from "../../core/RotationGallery";

/*
 * The rail of a published rotation, as numbers: its first abilities as a row of icons. The GCDs
 * stand on a groove, the oGCDs are smaller and raised between them; what is used before the pull
 * stands left of the pull line. The order counts, not the time: the icons follow each other.
 */

/** Between a GCD and the next icon, and between an oGCD and the next one. */
const GCD_GAP = 5;
const WEAVE_GAP = 3;
/** Before the pull line, and from it to the first icon after it. */
const PULL_BEFORE = 3;
const PULL_AFTER = 11;

export interface RailIcon {
  src: string;
  x: number;
  top: number;
  size: number;
  gcd: boolean;
  /** When the lit line reaches it, as a share of its way: 0 to 1. */
  delay: number;
}

/** The seconds before the pull, over what is used then. */
export interface RailTime {
  text: string;
  /** Its middle. */
  x: number;
}

export interface RailLayout {
  width: number;
  height: number;
  /** The middle of the groove, from the top. */
  middle: number;
  /** The pull line. */
  pull: number;
  icons: RailIcon[];
  times: RailTime[];
}

/** Seconds before the pull as players write them: "-5", "-0.7". */
const timeText = (at: number): string => {
  const seconds = Math.round(-at * 10) / 10;
  return seconds > 0 ? `-${seconds}` : "0";
};

export function railLayout(preview: RotationPreview, gcdSize: number, weaveSize: number): RailLayout {
  // how far the oGCDs rise above the GCDs: their lower edge stays a little over the groove
  const raise = Math.max(0, weaveSize + 5 - gcdSize / 2);
  const icons: Omit<RailIcon, "delay">[] = [];
  let x = 0;
  const put = (icon: string, gcd: boolean): number => {
    const size = gcd ? gcdSize : weaveSize;
    icons.push({ src: previewIconUrl(icon), x, top: gcd ? raise : 0, size, gcd });
    const middle = x + size / 2;
    x += size + (gcd ? GCD_GAP : WEAVE_GAP);
    return middle;
  };

  const times: (RailTime & { from: number })[] = [];
  for (const step of preview.before) {
    const middle = put(step.icon, step.gcd);
    const text = timeText(step.at);
    const last = times[times.length - 1];
    if (last?.text === text) {
      // used at the same time: one label over them all
      last.x = (last.from + middle) / 2;
    } else {
      times.push({ text, x: middle, from: middle });
    }
  }
  const pull = x + PULL_BEFORE;
  x = pull + PULL_AFTER;
  for (const step of preview.steps) {
    put(step.icon, step.gcd);
  }

  const width = Math.ceil(x);
  return {
    width,
    height: raise + gcdSize,
    middle: raise + gcdSize / 2,
    pull,
    icons: icons.map((icon) => ({ ...icon, delay: icon.x / width })),
    times: times.map(({ text, x: at }) => ({ text, x: at })),
  };
}
