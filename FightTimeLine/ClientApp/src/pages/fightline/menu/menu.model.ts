import { marker } from "@biesbjerg/ngx-translate-extract-marker";

/** The tables a plan can be opened as in a tab of its own, by the name they have in the link. */
export type TableTemplate = "defence" | "descriptive" | "mitigations" | "mitWithAbilities";

export type MenuCommandId =
  | "new" | "load" | "save" | "export" | "bossTemplates"
  | "tableView" | "fflogsImport" | "fflogsBossAttacks";

/** What the menu asks the page to do. */
export type MenuCommand = { id: MenuCommandId } | { id: "openTable"; template: TableTemplate };

export interface TableChoice {
  template: TableTemplate;
  labelKey: string;
}

export interface MenuItem {
  /** `openTable` is not a command of its own: it offers the tables to open. */
  id: MenuCommandId | "openTable";
  icon: string;
  labelKey: string;
  /** One line on what the command does. */
  hintKey: string;
  /** The line for someone who is not signed in, when the command needs an account. */
  signedOutHintKey?: string;
  choices?: readonly TableChoice[];
}

export interface MenuGroup {
  id: "plan" | "tables" | "fflogs";
  titleKey: string;
  items: readonly MenuItem[];
}

export const TABLE_CHOICES: readonly TableChoice[] = [
  { template: "defence", labelKey: marker("fightline.toolbar.menu.openAsTable.defence") },
  { template: "descriptive", labelKey: marker("fightline.toolbar.menu.openAsTable.timeline") },
  { template: "mitigations", labelKey: marker("fightline.toolbar.menu.openAsTable.mitigations") },
  { template: "mitWithAbilities", labelKey: marker("fightline.toolbar.menu.openAsTable.mitigationsWithAbilities") },
];

/** Every command of the plan menu. The help names them by these groups and labels. */
export const MENU_GROUPS: readonly MenuGroup[] = [
  {
    id: "plan",
    titleKey: marker("fightline.toolbar.menu.group.plan"),
    items: [
      {
        id: "new", icon: "file-add",
        labelKey: marker("fightline.toolbar.menu.new"),
        hintKey: marker("fightline.toolbar.menu.hint.new")
      },
      {
        id: "load", icon: "folder-open",
        labelKey: marker("fightline.toolbar.menu.load"),
        hintKey: marker("fightline.toolbar.menu.hint.load"),
        signedOutHintKey: marker("fightline.toolbar.menu.hint.loadSignedOut")
      },
      {
        id: "save", icon: "save",
        labelKey: marker("fightline.toolbar.menu.save"),
        hintKey: marker("fightline.toolbar.menu.hint.save"),
        signedOutHintKey: marker("fightline.toolbar.menu.hint.saveSignedOut")
      },
      {
        id: "export", icon: "download",
        labelKey: marker("fightline.toolbar.menu.export._"),
        hintKey: marker("fightline.toolbar.menu.hint.export")
      },
      {
        id: "bossTemplates", icon: "profile",
        labelKey: marker("fightline.toolbar.menu.bossTemplates"),
        hintKey: marker("fightline.toolbar.menu.hint.bossTemplates")
      },
    ]
  },
  {
    id: "tables",
    titleKey: marker("fightline.toolbar.menu.group.tables"),
    items: [
      {
        id: "tableView", icon: "table",
        labelKey: marker("fightline.toolbar.menu.tableview"),
        hintKey: marker("fightline.toolbar.menu.hint.tableview")
      },
      {
        id: "openTable", icon: "export",
        labelKey: marker("fightline.toolbar.menu.openAsTable._"),
        hintKey: marker("fightline.toolbar.menu.hint.openAsTable"),
        choices: TABLE_CHOICES
      },
    ]
  },
  {
    id: "fflogs",
    titleKey: marker("fightline.toolbar.menu.fflogs._"),
    items: [
      {
        id: "fflogsImport", icon: "cloud-download",
        labelKey: marker("fightline.toolbar.menu.fflogs.import"),
        hintKey: marker("fightline.toolbar.menu.hint.fflogsImport")
      },
      {
        id: "fflogsBossAttacks", icon: "swap",
        labelKey: marker("fightline.toolbar.menu.fflogs.importBossAttacks"),
        hintKey: marker("fightline.toolbar.menu.hint.fflogsBossAttacks")
      },
    ]
  },
];

export interface MenuOptions {
  /** The game has reports to import from. */
  showImport: boolean;
  signedIn: boolean;
}

/**
 * The menu for the plan as it is: without the FFLogs commands for a game that has no reports,
 * and with the lines that say to sign in for someone who is not.
 */
export function menuGroups(options: MenuOptions, groups: readonly MenuGroup[] = MENU_GROUPS): MenuGroup[] {
  return groups
    .filter(g => g.id !== "fflogs" || options.showImport)
    .map(g => ({
      ...g,
      items: g.items.map(i => (!options.signedIn && i.signedOutHintKey ? { ...i, hintKey: i.signedOutHintKey } : i))
    }));
}

// characters a file name cannot have on one system or another, and those that are not shown
const UNSAFE_IN_FILE_NAME = /[\\/:*?"<>|\u0000-\u001f\u007f]+/g;

/** The name of the file a plan is exported to: the name of the plan, or `plan` when it has none. */
export function exportFileName(planName: string | null | undefined, extension = ".json"): string {
  const name = (planName || "")
    .replace(UNSAFE_IN_FILE_NAME, " ")
    .replace(/\s+/g, " ")
    .trim()
    // a name of dots only would be a hidden or a special file
    .replace(/^\.+/, "")
    .slice(0, 80)
    .trim();
  return (name || "plan") + extension;
}
