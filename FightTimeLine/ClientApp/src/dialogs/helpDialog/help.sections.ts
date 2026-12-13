import { textAssetUrl } from "../../helpers/textAssets";
import { marker } from "@biesbjerg/ngx-translate-extract-marker";

/**
 * The sections of the help dialog, in reading order. Each one is the markdown file
 * assets/docs/<language>/<id>.md. A section links to another with a markdown link to "#<id>".
 * `title` is the English title; the dialog shows the translation of `titleKey`.
 */
export interface HelpSection {
  id: string;
  title: string;
  titleKey: string;
  group: string;
}

const GROUP_START = marker("help.group.start");
const GROUP_PLANNING = marker("help.group.planning");
const GROUP_DATA = marker("help.group.data");
const GROUP_REFERENCE = marker("help.group.reference");

export const HELP_SECTIONS: readonly HelpSection[] = [
  { id: "welcome", title: "What you can do", titleKey: marker("help.section.welcome"), group: GROUP_START },
  { id: "quick-start", title: "Your first plan in 5 minutes", titleKey: marker("help.section.quick-start"), group: GROUP_START },
  { id: "home", title: "Home page", titleKey: marker("help.section.home"), group: GROUP_START },
  { id: "timeline", title: "Working with the timeline", titleKey: marker("help.section.timeline"), group: GROUP_PLANNING },
  { id: "boss-attacks", title: "Boss attacks and phases", titleKey: marker("help.section.boss-attacks"), group: GROUP_PLANNING },
  { id: "party", title: "Jobs and abilities", titleKey: marker("help.section.party"), group: GROUP_PLANNING },
  { id: "mitigation", title: "Checking mitigation", titleKey: marker("help.section.mitigation"), group: GROUP_PLANNING },
  { id: "view-filter", title: "Filter and View options", titleKey: marker("help.section.view-filter"), group: GROUP_PLANNING },
  { id: "rotation", title: "Rotation planner", titleKey: marker("help.section.rotation"), group: GROUP_PLANNING },
  { id: "fflogs", title: "Importing from FFLogs", titleKey: marker("help.section.fflogs"), group: GROUP_DATA },
  { id: "templates", title: "Boss templates", titleKey: marker("help.section.templates"), group: GROUP_DATA },
  { id: "tables", title: "Table views", titleKey: marker("help.section.tables"), group: GROUP_DATA },
  { id: "save-share", title: "Saving, sharing and co-op", titleKey: marker("help.section.save-share"), group: GROUP_DATA },
  { id: "mitigation-reference", title: "Mitigation reference", titleKey: marker("help.section.mitigation-reference"), group: GROUP_REFERENCE },
  { id: "settings", title: "Settings", titleKey: marker("help.section.settings"), group: GROUP_REFERENCE },
  { id: "shortcuts", title: "Mouse and keyboard", titleKey: marker("help.section.shortcuts"), group: GROUP_REFERENCE },
  { id: "faq", title: "FAQ and troubleshooting", titleKey: marker("help.section.faq"), group: GROUP_REFERENCE },
];

export const DEFAULT_HELP_SECTION = HELP_SECTIONS[0].id;

/** The languages the help is written in; the first one is used for any other language. */
export const HELP_LANGUAGES: readonly string[] = ["en", "de", "fr", "ja", "cn"];

export function helpLanguage(lang: string | null | undefined): string {
  return HELP_LANGUAGES.includes(lang) ? lang : HELP_LANGUAGES[0];
}

export function helpSectionUrl(id: string, lang?: string): string {
  return textAssetUrl("assets/docs/" + helpLanguage(lang) + "/" + id + ".md");
}

export function findHelpSection(id: string | null | undefined): HelpSection | undefined {
  return HELP_SECTIONS.find((s) => s.id === id);
}

/** The section before or after the given one in reading order, if there is one. */
export function adjacentHelpSection(id: string, step: -1 | 1): HelpSection | undefined {
  const index = HELP_SECTIONS.findIndex((s) => s.id === id);
  return index < 0 ? undefined : HELP_SECTIONS[index + step];
}

/** The section a link in the help points to: "#mitigation" points to the section "mitigation". */
export function sectionFromHref(href: string | null | undefined): string | undefined {
  if (!href) {
    return undefined;
  }
  const hash = href.indexOf("#");
  if (hash < 0) {
    return undefined;
  }
  const id = href.slice(hash + 1);
  return findHelpSection(id) ? id : undefined;
}

/**
 * The sections whose English title or text holds every word of the query, in reading
 * order. The text of a section may start with its translated title, to find that too.
 * An empty query matches every section.
 */
export function searchHelpSections(
  query: string,
  texts: Readonly<Record<string, string>>
): HelpSection[] {
  const words = (query || "").toLowerCase().split(/\s+/).filter((w) => w.length > 0);
  if (words.length === 0) {
    return [...HELP_SECTIONS];
  }
  return HELP_SECTIONS.filter((s) => {
    const haystack = (s.title + "\n" + (texts[s.id] || "")).toLowerCase();
    return words.every((w) => haystack.includes(w));
  });
}

/** The sections grouped for the menu, keeping reading order. `group` is a translation key. */
export function groupHelpSections(
  sections: readonly HelpSection[]
): { group: string; sections: HelpSection[] }[] {
  const result: { group: string; sections: HelpSection[] }[] = [];
  for (const s of sections) {
    let entry = result.find((r) => r.group === s.group);
    if (!entry) {
      entry = { group: s.group, sections: [] };
      result.push(entry);
    }
    entry.sections.push(s);
  }
  return result;
}
