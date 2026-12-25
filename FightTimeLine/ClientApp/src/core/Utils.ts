import { ITableOptions, ITableOptionSettings } from "./ExportModels";
import { TimeOffset } from "./Models";
import * as _ from "lodash";
import { FilterXSS } from "xss";

export const startOffsetConst = new Date(2000,1,1,0,0,0).valueOf() as number;

// Descriptions come from a third-party API and are shown as HTML:
// keep their line breaks and coloured spans, drop everything else.
const descriptionFilter = new FilterXSS({
  whiteList: { br: [], span: ["style"] },
  css: { whiteList: { color: true } },
  stripIgnoreTag: true,
  stripIgnoreTagBody: ["script", "style"],
});

/**
 * The text under a tick of the time axis, from the time since the pull in milliseconds.
 * A whole minute reads "1:00" and the seconds between read "10", "20"…, so the minutes
 * need no second row of labels. Undefined for a scale the plan never zooms to.
 *
 * After a checkpoint the ticks need not be at whole minutes of the clock that restarted there:
 * with the `step` between two ticks, the first one of each minute reads "1:07".
 */
export function axisLabel(diff: number, scale: string, step = 1): string | undefined {
  const sign = diff < 0 ? "-" : "";
  const total = Math.round(Math.abs(diff) / 1000);
  const minutes = Math.floor(total / 60);
  const seconds = total % 60;
  const whole = `${sign}${minutes}:${String(seconds).padStart(2, "0")}`;
  switch (scale) {
    case "second":
      return seconds < step ? whole : `${sign}${seconds}`;
    case "minute":
      return whole;
    default:
      return undefined;
  }
}

export class Utils {
  static sanitizeDescription(html: string): string {
    return descriptionFilter.process(html);
  }

  static entityMap: { [name: string]: string } = {
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
    "/": "&#x2F;",
  };
  static escapeHtml(source: string) {
    return String(source).replace(
      /[&<>"'\/]/g,
      (s: string) => this.entityMap[s]
    );
  }

  static getDateFromOffset(
    offset: number | string = 0
  ): Date {
    let d = new Date(startOffsetConst);
    if (typeof offset === "number") {
      d.setSeconds(offset);
    } else {
      const parts = offset.split(":");
      const mins = Math.abs(+parts[0]);
      const secs = +parts[1];
      const n =
        (offset.indexOf("-") >= 0 ? -1 : 1) * (mins * 60 * 1000 + secs * 1000);
      d = new Date((d.valueOf() as number) + n);
    }

    return d;
  }

  static inRange(
    startOffset: TimeOffset,
    endOffset: TimeOffset,
    toCheckOffset: string
  ): boolean {
    const orig = this.getDateFromOffset(toCheckOffset);
    return (
      orig >= this.getDateFromOffset(startOffset) &&
      orig <= this.getDateFromOffset(endOffset)
    );
  }

  static inRangeDates(
    startOffset: Date,
    endOffset: Date,
    toCheckOffset: Date
  ): boolean {
    const orig = toCheckOffset;
    return orig >= startOffset && orig <= endOffset;
  }

  static formatTime(date: Date, showSign = false): TimeOffset {
    const d = startOffsetConst;
    const padLeft = (nr: number, n: number, str?: string): string =>
      new Array(n - String(nr).length + 1).join(str || "0") + nr;
    const dc = date.valueOf() as number;
    const plusSign = dc - d >= 0 ? (showSign && dc - d !== 0 ? "+" : "") : "-";
    const formatFuncv = (dt: Date) =>
      `${plusSign}${padLeft(dt.getMinutes(), 2)}:${padLeft(
        dt.getSeconds(),
        2
      )}` as TimeOffset;
    const formatted = formatFuncv(new Date(Math.abs(dc - d) + d));
    return formatted;
  }

  static offsetDiff(start: TimeOffset, end: TimeOffset): string {
    const result = Utils.formatTime(
      new Date(
        startOffsetConst +
          Utils.getDateFromOffset(start).valueOf() -
          Utils.getDateFromOffset(end).valueOf()
      ),
      true
    );
    if (result === "00:00") {
      return "";
    }
    return result;
  }

  static clone<T>(obj: T): T {
    return JSON.parse(JSON.stringify(obj)) as T;
  }

  static groupBy<T>(
    input: T[],
    keyFn: (x: T) => string
  ): { [key: string]: T[] } {
    const group: { [name: string]: T[] } = {};
    input.forEach((value) => {
      const key = keyFn(value);
      if (group[key]) {
        group[key].push(value);
      } else {
        group[key] = [value];
      }
    });
    return group;
  }

  /** The labels of the time axis. `partStart` gives where the clock started that a time is told by: the pull, or a checkpoint. */
  static format(partStart: (at: number) => number = () => startOffsetConst) {
    return {
      minorLabels: (date: Date, scale: string, step: number) => {
        const at = date.valueOf() as number;
        const start = partStart(at);
        // from the pull on the ticks are at whole minutes: only those are written with their minute
        return axisLabel(at - start, scale, start === startOffsetConst ? 1 : step) ?? String(date);
      },
      majorLabels: (date: Date, scale: string, step: number) => {
        const diff =
          (date.valueOf() as number) - (startOffsetConst);
        const cd = new Date(Math.abs(diff) + (startOffsetConst));
        let result;
        switch (scale) {
          case "second":
            result = (diff < 0 ? -1 : 1) * cd.getMinutes();
            break;
          case "minute":
            result = 0;
            break;
          default:
            return new Date(date);
        }
        return result;
      },
    };
  }

  static serializeOptions(
    values: ITableOptions,
    options: ITableOptionSettings
  ): string {
    const filtered = Object.keys(values).reduce((acc, val) => {
      const s = options.find((f) => f.name === val);
      if (s) {
        if (Array.isArray(values[val])) {
          // compare copies: sorting in place would reorder the option values themselves
          const defaults = s.defaultValue && [...s.defaultValue].sort();
          if (!_.isEqual(defaults, [...values[val]].sort())) {
            acc.append(val, String(values[val]));
          }
        } else if (s.defaultValue !== values[val]) {
          acc.append(val, values[val]);
        }
      }
      return acc;
    }, new URLSearchParams());

    return filtered.toString();
  }


}

export function addSeconds(date: Date | number, seconds: number): Date {
  if (typeof date === "number") {
    return new Date(date + seconds * 1000);
  }
  return new Date(date.getTime() + seconds * 1000);
}

export function addMinutes(date: Date | number, minutes: number): Date {
  return addSeconds(date, minutes * 60);
}

