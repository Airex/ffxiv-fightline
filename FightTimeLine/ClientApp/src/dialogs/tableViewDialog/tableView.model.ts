import { marker } from "@biesbjerg/ngx-translate-extract-marker";
import {
  IExportCell, IExportColumn, IExportRow, ITableOptions, NumberRangeOptionsSetting, TableOptionSettingType, TagsOptionsSetting, trimCheckpointRows,
} from "../../core/ExportModels";
import { TABLE_CHOICES, TableChoice, TableTemplate } from "../../pages/fightline/menu/menu.model";

/** The tables the dialog shows: the same as the menu opens in a tab, with the same names. */
export const TABLE_VIEW_CHOICES: readonly TableChoice[] = TABLE_CHOICES;

const STORAGE_KEY = "tableViewTemplate";

/** The table shown last, else the first. */
export const startTemplate = (stored: string | null): TableTemplate =>
  TABLE_VIEW_CHOICES.find((c) => c.template === stored)?.template ?? TABLE_VIEW_CHOICES[0].template;

export const loadTemplate = (): TableTemplate => {
  try {
    return startTemplate(localStorage.getItem(STORAGE_KEY));
  } catch {
    return startTemplate(null);
  }
};

export const saveTemplate = (template: TableTemplate): void => {
  try {
    localStorage.setItem(STORAGE_KEY, template);
  } catch {
    // private mode: the first table is shown next time
  }
};

/** What each cell shows, and how big the icons are: the options every table has. */
export const commonOptions = (): [TagsOptionsSetting, NumberRangeOptionsSetting] => [
  {
    name: "cellOptions",
    defaultValue: ["icon", "text", "target"],
    displayName: marker("dialog.tableView.cellOptions"),
    kind: TableOptionSettingType.Tags,
    description: "",
    visible: true,
    options: {
      items: [
        { id: "icon", checked: true, text: marker("dialog.tableView.cell.icon") },
        { id: "text", checked: true, text: marker("dialog.tableView.cell.text") },
        { id: "offset", checked: false, text: marker("dialog.tableView.cell.offset") },
        { id: "target", checked: true, text: marker("dialog.tableView.cell.target") },
      ],
    },
  },
  {
    name: "iconSize",
    defaultValue: 16,
    displayName: marker("dialog.tableView.iconSize"),
    kind: TableOptionSettingType.NumberRange,
    visible: true,
    description: "",
    options: { min: 16, max: 48, step: 1 },
  },
];

/** The values the options start with. */
export const defaultsOf = (settings: { name: string; defaultValue?: any }[]): ITableOptions =>
  settings.reduce((acc, s) => ({ ...acc, [s.name]: s.defaultValue }), {} as ITableOptions);

/** What the cells show, read from the options. */
export const cellFlags = (options: ITableOptions | undefined) => {
  const shown: string[] = options?.cellOptions || [];
  return {
    showIcon: shown.includes("icon"),
    showText: shown.includes("text"),
    showOffset: shown.includes("offset"),
    showTarget: shown.includes("target"),
    iconSize: (options?.iconSize as number) || 16,
  };
};

/**
 * The rows that pass the filters of their columns. In those rows each item of a cell is marked
 * visible or not: hidden by the filter of its column, or shown once when it repeats down the table.
 */
export const applyFilters = (
  rows: IExportRow[],
  columns: IExportColumn[],
  filterData: Record<string, any>
): IExportRow[] => {
  const unique = new Set<string>();
  const markItems = (cell: IExportCell, data: string[] | undefined) => {
    cell.items.forEach((it) => {
      it.visible = true;
      if (it.filterFn && data && !it.filterFn(data)) {
        it.visible = false;
        return;
      }
      if (cell.disableUnique || !it.refId) {
        return;
      }
      if (unique.has(it.refId)) {
        it.visible = false;
      } else {
        unique.add(it.refId);
      }
    });
  };

  const filtered = rows.filter((row) => {
    if (row.checkpoint) {
      return true;
    }
    const visible = columns.every((c) => !c.filterFn || !filterData[c.name] || c.filterFn(filterData[c.name], row, c));
    if (visible) {
      row.cells.forEach((cell, index) => markItems(cell, filterData[columns[index]?.name]));
    }
    return visible;
  });
  return trimCheckpointRows(filtered, (row) => !!row.checkpoint);
};
