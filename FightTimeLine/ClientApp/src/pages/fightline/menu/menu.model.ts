import { marker } from "@biesbjerg/ngx-translate-extract-marker";

/** The tables a plan can be opened as in a tab of its own, by the name they have in the link. */
export type TableTemplate =
  | "defence" | "descriptive" | "mitigations" | "mitWithAbilities" | "damageTaken" | "cooldownUse" | "cheatSheet";

export type MenuCommandId =
  | "new" | "load" | "save" | "versions" | "copyLink" | "share" | "publish" | "gallery" | "export" | "bossTemplates" | "attackCatalogs" | "clearUses"
  | "tableView" | "openTimeline" | "image" | "fflogsImport" | "fflogsBossAttacks" | "comparePull" | "reportStats";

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
  /** The line for when the command cannot be used now. */
  disabledHintKey?: string;
  /** The line for a plan set to Only editors, when the command does something else to others then. */
  editorsOnlyHintKey?: string;
  /** The line on a published copy, when the command does something else there. */
  publishedHintKey?: string;
  /** Set by `menuGroups` for a command that cannot be used now. */
  disabled?: boolean;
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
  { template: "damageTaken", labelKey: marker("fightline.toolbar.menu.openAsTable.damageTaken") },
  { template: "cooldownUse", labelKey: marker("fightline.toolbar.menu.openAsTable.cooldownUse") },
  { template: "cheatSheet", labelKey: marker("fightline.toolbar.menu.openAsTable.cheatSheet") },
];

/** The line of a command that changes the plan, on a plan that is view-only for the user. */
const VIEW_ONLY_HINT = marker("fightline.toolbar.menu.hint.viewOnly");

/** The commands of the Plan group after New, which is not the same on a table. */
const PLAN_COMMANDS: readonly MenuItem[] = [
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
    id: "versions", icon: "history",
    labelKey: marker("fightline.toolbar.menu.versions"),
    hintKey: marker("fightline.toolbar.menu.hint.versions")
  },
  {
    id: "copyLink", icon: "link",
    labelKey: marker("fightline.toolbar.menu.copyLink"),
    hintKey: marker("fightline.toolbar.menu.hint.copyLink"),
    editorsOnlyHintKey: marker("fightline.toolbar.menu.hint.copyLinkEditorsOnly"),
    publishedHintKey: marker("fightline.toolbar.menu.hint.copyLinkPublished"),
    disabledHintKey: marker("fightline.toolbar.menu.hint.copyLinkUnsaved")
  },
  {
    id: "share", icon: "team",
    labelKey: marker("fightline.toolbar.menu.share"),
    hintKey: marker("fightline.toolbar.menu.hint.share")
  },
  {
    id: "publish", icon: "global",
    labelKey: marker("fightline.toolbar.menu.publish"),
    hintKey: marker("fightline.toolbar.menu.hint.publish")
  },
  {
    id: "gallery", icon: "appstore",
    labelKey: marker("fightline.toolbar.menu.gallery"),
    hintKey: marker("fightline.toolbar.menu.hint.gallery")
  },
  {
    id: "export", icon: "download",
    labelKey: marker("fightline.toolbar.menu.export._"),
    hintKey: marker("fightline.toolbar.menu.hint.export")
  },
  {
    id: "bossTemplates", icon: "profile",
    labelKey: marker("fightline.toolbar.menu.bossTemplates"),
    hintKey: marker("fightline.toolbar.menu.hint.bossTemplates"),
    disabledHintKey: VIEW_ONLY_HINT
  },
  {
    id: "attackCatalogs", icon: "book",
    labelKey: marker("fightline.toolbar.menu.attackCatalogs"),
    hintKey: marker("fightline.toolbar.menu.hint.attackCatalogs")
  },
  {
    id: "clearUses", icon: "clear",
    labelKey: marker("fightline.toolbar.menu.clearUses"),
    hintKey: marker("fightline.toolbar.menu.hint.clearUses"),
    disabledHintKey: VIEW_ONLY_HINT
  },
];

const BOSS_ATTACKS_IMPORT: MenuItem = {
  id: "fflogsBossAttacks", icon: "swap",
  labelKey: marker("fightline.toolbar.menu.fflogs.importBossAttacks"),
  hintKey: marker("fightline.toolbar.menu.hint.fflogsBossAttacks"),
  disabledHintKey: VIEW_ONLY_HINT
};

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
      ...PLAN_COMMANDS,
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
      BOSS_ATTACKS_IMPORT,
      {
        id: "comparePull", icon: "diff",
        labelKey: marker("fightline.toolbar.menu.fflogs.comparePull"),
        hintKey: marker("fightline.toolbar.menu.hint.comparePull")
      },
      {
        id: "reportStats", icon: "bar-chart",
        labelKey: marker("fightline.toolbar.menu.fflogs.reportStats"),
        hintKey: marker("fightline.toolbar.menu.hint.reportStats")
      },
    ]
  },
];

/**
 * The menu of a plan opened as a table: the same commands, for the table. New and the FFLogs
 * import start the new plan in the table the menu is on, and the tables group moves the plan to
 * the timeline or to another table, in the same tab.
 */
export const TABLE_MENU_GROUPS: readonly MenuGroup[] = [
  {
    id: "plan",
    titleKey: marker("fightline.toolbar.menu.group.plan"),
    items: [
      {
        id: "new", icon: "file-add",
        labelKey: marker("fightline.toolbar.menu.new"),
        hintKey: marker("fightline.toolbar.menu.hint.newTable")
      },
      ...PLAN_COMMANDS,
    ]
  },
  {
    id: "tables",
    titleKey: marker("fightline.toolbar.menu.group.tables"),
    items: [
      {
        id: "openTimeline", icon: "field-time",
        labelKey: marker("fightline.toolbar.menu.openTimeline"),
        hintKey: marker("fightline.toolbar.menu.hint.openTimeline")
      },
      {
        id: "openTable", icon: "table",
        labelKey: marker("fightline.toolbar.menu.switchTable"),
        hintKey: marker("fightline.toolbar.menu.hint.switchTable"),
        choices: TABLE_CHOICES
      },
      {
        id: "image", icon: "picture",
        labelKey: marker("fightline.toolbar.menu.image"),
        hintKey: marker("fightline.toolbar.menu.hint.image"),
        disabledHintKey: marker("fightline.toolbar.menu.hint.imageEmpty")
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
        hintKey: marker("fightline.toolbar.menu.hint.fflogsImportTable")
      },
      BOSS_ATTACKS_IMPORT,
    ]
  },
];

/** The table of a link, whatever its case (`mitwithabilities` opens Mitigations with abilities). */
export function tableTemplateOf(name: string | null | undefined): TableTemplate | undefined {
  const lower = (name || "").toLowerCase();
  return TABLE_CHOICES.find(c => c.template.toLowerCase() === lower)?.template;
}

export interface MenuOptions {
  /** The game has reports to import from. */
  showImport: boolean;
  signedIn: boolean;
  /** The table the menu is on; none on the timeline. */
  table?: TableTemplate;
  /** The commands that cannot be used now, as Image for a table without rows. */
  disabled?: readonly MenuCommandId[];
  /** The plan is set to Only editors: Copy link says that its link opens the plan view-only. */
  editorsOnly?: boolean;
  /** The page shows a published copy, which has no editors, no versions and nothing to publish. */
  published?: boolean;
}

/** What a published copy does not have: it is not a plan of its owner's, only a copy of one. */
const NOT_ON_PUBLISHED: readonly MenuItem["id"][] = ["versions", "share", "publish", "gallery"];

/**
 * The menu for the plan as it is: without the FFLogs commands for a game that has no reports,
 * with the lines that say to sign in for someone who is not, the commands that cannot be used
 * now greyed out, and on a table without the table it is on among those to switch to. A published
 * copy has no commands for what only a plan has.
 */
export function menuGroups(
  options: MenuOptions,
  groups: readonly MenuGroup[] = options.table ? TABLE_MENU_GROUPS : MENU_GROUPS
): MenuGroup[] {
  return groups
    .filter(g => g.id !== "fflogs" || options.showImport)
    .map(g => ({
      ...g,
      items: g.items.filter(i => !options.published || !NOT_ON_PUBLISHED.includes(i.id)).map(i => {
        if (!options.signedIn && i.signedOutHintKey) {
          i = { ...i, hintKey: i.signedOutHintKey };
        }
        if (options.editorsOnly && i.editorsOnlyHintKey) {
          i = { ...i, hintKey: i.editorsOnlyHintKey };
        }
        if (options.published && i.publishedHintKey) {
          i = { ...i, hintKey: i.publishedHintKey };
        }
        if (i.id !== "openTable" && options.disabled?.includes(i.id)) {
          i = { ...i, disabled: true, hintKey: i.disabledHintKey || i.hintKey };
        }
        if (i.choices && options.table) {
          i = { ...i, choices: i.choices.filter(c => c.template !== options.table) };
        }
        return i;
      })
    }));
}

const unavailable = new Map<string, readonly MenuCommandId[]>();

/** The commands that change the plan. Save is not one: a plan of someone else is saved as a copy. */
const CHANGING_COMMANDS: readonly MenuCommandId[] = ["bossTemplates", "clearUses", "fflogsBossAttacks"];

/**
 * The commands greyed out for the state of the page: Copy link until the plan has the link it
 * keeps, Image for a table without rows, and those that change the plan while it is view-only
 * for the user. The same state gives the same list, so a page can
 * hand it to the menu on every check of its template.
 */
export function unavailableCommands(state: { linkReady: boolean; imageReady?: boolean; viewOnly?: boolean }): readonly MenuCommandId[] {
  const ids: MenuCommandId[] = [];
  if (!state.linkReady) {
    ids.push("copyLink");
  }
  if (state.imageReady === false) {
    ids.push("image");
  }
  if (state.viewOnly) {
    ids.push(...CHANGING_COMMANDS);
  }
  const key = ids.join();
  if (!unavailable.has(key)) {
    unavailable.set(key, ids);
  }
  return unavailable.get(key);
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
