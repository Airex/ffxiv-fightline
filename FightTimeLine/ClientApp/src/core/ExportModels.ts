import { AbilityType, ISettingData, TimeOffset } from "./Models";

export interface ExportAttack {
  id: string;
  name: string;
  type: number;
  offset: TimeOffset;
  tags: string[];
  desc: string;
  color: string;
}

export interface ExportDowntime {
  id: string;
  start: TimeOffset;
  end: TimeOffset;
  comment: string;
  color: string;
}

export interface ExportBoss {
  attacks: ExportAttack[];
  downTimes: ExportDowntime[];
}

export interface ExportBossTarget {
  target: string;
  start: TimeOffset;
  end: TimeOffset;
}

export interface ExportJob {
  id: string;
  name: string;
  role: number;
  order: number;
  pet: string;
  icon: string;
}

export interface ExportAbility {
  id: string;
  job: string;
  name: string;
  type: AbilityType;
  duration: number;
  start: TimeOffset;
  icon: string;
  settings: ISettingData[];
  level?: [number, number?];
}

export interface ExportDataData {
  boss: ExportBoss;
  initialTarget: string;
  bossTargets: ExportBossTarget[];
  jobs: ExportJob[];
  abilities: ExportAbility[];
}

export class ExportData {
  name: string;
  userName: string;
  data: ExportDataData;
}

export interface IExportResultSet {
  headers: IExportColumn[][];
  columns: IExportColumn[];
  rows: IExportRow[];
  title: string;
  filterByFirstEntry: boolean;
}

export interface ColumnFilterItem {
  text: string;
  value: any;
  byDefault?: boolean;
}

export type ColumnAlign = "left" | "right" | "center" | null;

export type ColumnFilterFunc = (
  a: any,
  data: IExportRow,
  c?: IExportColumn
) => boolean;

export interface IExportColumn {
  type?: string;
  text: string;
  icon?: string;
  iconSize?: number;
  align?: ColumnAlign;
  refId?: string;
  cursor?: string;
  listOfFilter?: ColumnFilterItem[];
  filterFn?: ColumnFilterFunc;
  backgroundColor?: string;
  name?: string;
  width?: string | null;
  colSpan?: number;
  rowSpan?: number;
  /** classes of the header cell, as the role of a job */
  className?: string;
  /** shown when the header is pointed at, as the name of an ability shown as an icon */
  tooltip?: string;
  /** stays at the left while the table is scrolled sideways */
  sticky?: boolean;
  /** the job whose columns this header groups: a table that is edited can remove it */
  jobId?: string;
}

export interface IExportRow {
  cells: IExportCell[];
  filterData?: any;
  /** Set on a row that only says the fight restarts there: its text, over every column. It has no cells. */
  checkpoint?: string;
}

/**
 * The rows without the Checkpoint rows that no other row comes after any more, as after a filter
 * left rows out: such a row says where the rows after it are.
 */
export function trimCheckpointRows<R>(rows: R[], isCheckpoint: (row: R) => boolean): R[] {
  let end = rows.length;
  while (end > 0 && isCheckpoint(rows[end - 1])) {
    end--;
  }
  return end === rows.length ? rows : rows.slice(0, end);
}

export interface IExportCell {
  items: IExportItem[];
  align?: ColumnAlign;
  disableUnique?: boolean;
  colorFn?: (data: any) => string;
  bgRefIdFn?: (data: any) => string;
  /** its items are drawn as plain text, not as tags */
  noTag?: boolean;
  /** its plain items are drawn one under another, not side by side */
  lines?: boolean;
  /** classes of the table cell */
  cellClass?: string;
}

export type ExportItemType = "common" | "checkbox";

export type IExportItem = IExportItemCheckbox | IExportItemCommon;

export function isExportItemCheckbox(
  item: IExportItem
): item is IExportItemCheckbox {
  return item.type === "checkbox";
}

export function isExportItemCommon(
  item: IExportItem
): item is IExportItemCommon {
  return item.type === "common";
}

export function isBooleanOptionsSetting(
  setting: ITableOptionsSetting
): setting is BooleanOptionsSetting {
  return setting.kind === TableOptionSettingType.Boolean;
}

export function isNumberRangeOptionsSetting(
  setting: ITableOptionsSetting
): setting is NumberRangeOptionsSetting {
  return setting.kind === TableOptionSettingType.NumberRange;
}

export function isLimitedNumberRangeOptionsSetting(
  setting: ITableOptionsSetting
): setting is LimitedNumberRangeOptionsSetting {
  return setting.kind === TableOptionSettingType.LimitedNumberRange;
}

export function isTagsOptionsSetting(
  setting: ITableOptionsSetting
): setting is TagsOptionsSetting {
  return setting.kind === TableOptionSettingType.Tags;
}

export function isChoiceOptionsSetting(
  setting: ITableOptionsSetting
): setting is ChoiceOptionsSetting {
  return setting.kind === TableOptionSettingType.Choice;
}

export type IExportItemBase = {
  visible?: boolean;
  filterFn?: (a: string[]) => boolean;
  refId?: string;
};

/**
 * What an ability does at an attack, drawn as the cell of the ability:
 * - covered: it is used for this attack (the first attack its effect covers);
 * - continued: an earlier use still covers this attack;
 * - cooldown: it is on recast, its effect over;
 * - available: it can be used for this attack;
 * - blocked: it is ready, but a use here would still be on recast at a later use.
 */
export type UseState = "covered" | "continued" | "cooldown" | "available" | "blocked";

export type IExportItemCheckbox = IExportItemBase & {
  type: "checkbox";
  checked: boolean;
  disabled?: boolean;
  onChanged: (id: string, checked: boolean) => void;
  id: string;
  /** drawn as the state of an ability at an attack rather than as a checkbox */
  state?: UseState;
  /** a short text in the cell, as the time of a use */
  label?: string;
  tooltip?: string;
};

export type IExportItemCommon = IExportItemBase & {
  type: "common";
  text: string;
  icon?: string;
  color?: string;

  targetIcon?: string;
  usageOffset?: string;
  clone?: boolean;
  tooltip?: string;
  fullWidth?: boolean;
  ignoreIconScale?: boolean;
  ignoreShowIcon?: boolean;
  ignoreShowText?: boolean;
  allowIconsOnly?: boolean;
  /** how plain text is drawn: mitigation, shield, death, muted */
  tone?: string;
  /** a dot before plain text, in the colour of an attack ("" for none) */
  dot?: string;
};

/** Gives the text of a translation key; without one the key itself is the text. */
export type Translate = (key: string, params?: Record<string, unknown>) => string;

export const noTranslation: Translate = (key) => key;

/** A line of the legend above a table: what a state of a cell means. */
export interface ITableLegendEntry {
  state: UseState | "death";
  labelKey: string;
}

export enum TableOptionSettingType {
  Boolean,
  NumberRange,
  Tags,
  LimitedNumberRange,
  /** one of a list, as a player; appended: the numbers of the others are kept in links */
  Choice,
}

export interface ITableOptionsSetting<TOptions = any> {
  name: string;
  kind: TableOptionSettingType;
  description?: string;
  defaultValue?: any;
  initialValue?: any;
  displayName: string;
  visible: boolean;
  options?: TOptions;
  onChange?: (value) => void;
}

export interface BooleanOptionsSetting
  extends ITableOptionsSetting<{ true?: string; false?: string }> {
  kind: TableOptionSettingType.Boolean;
}

export interface NumberRangeOptionsSetting
  extends ITableOptionsSetting<{ min: number; max: number; step?: number }> {
  kind: TableOptionSettingType.NumberRange;
}

export interface LimitedNumberRangeOptionsSetting
  extends ITableOptionsSetting<{ min: number; max: number; marks?: any }> {
  kind: TableOptionSettingType.LimitedNumberRange;
}

export type TableOptionsSettingItem = {
  id: string;
  checked: boolean;
  text?: string;
  icon?: string;
};

export interface TagsOptionsSetting
  extends ITableOptionsSetting<{ items: TableOptionsSettingItem[] }> {
  kind: TableOptionSettingType.Tags;
}

/** One of the things to choose from, as a job with its icon. */
export type TableOptionsChoiceItem = {
  id: string;
  text: string;
  icon?: string;
};

/** One of a list: its value is the id of the item chosen. */
export interface ChoiceOptionsSetting
  extends ITableOptionsSetting<{ items: TableOptionsChoiceItem[] }> {
  kind: TableOptionSettingType.Choice;
}

export type ITableOptionSettings = ITableOptionsSetting[];

export interface ITableOptions {
  [name: string]: any;
}

/**
 * The width of a table whose columns all have a width in pixels: their sum, else "max-content".
 * ng-zorro gives it to the table of the headers and to that of the rows alike, so their columns
 * line up; with "max-content" a header wider than its column widens it in one table only.
 */
export function tableWidth(columns: IExportColumn[]): string {
  let sum = 0;
  for (const column of columns) {
    const px = /^(\d+(?:\.\d+)?)px$/.exec(column.width || "");
    if (!px) {
      return "max-content";
    }
    sum += +px[1];
  }
  return sum + "px";
}
