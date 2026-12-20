/*
 * Small made-up job guide pages for the specs, in the markup of the real ones (checked on
 * 2026-12-20): the marks of a new or changed row before it, then the row.
 */

export interface RowSpec {
  id: string;
  name?: string;
  level?: number;
  /** The recast cell as written; undefined for a row without one (a trait). */
  recast?: string;
  /** The tooltip, lines joined with <br>; undefined for a row without the cell. */
  content?: string;
  updated?: number;
  added?: number;
}

function marks(r: RowSpec): string {
  const attrs = `\n\tdata-new="${r.added || 0}"\n\tdata-updated="${r.updated || 0}"\n>`;
  return (
    `<tr class="new js__jobguide_new_one hide"${attrs}\n\t<td colspan="9"><img src="x.png" alt=""></td>\n</tr>\n` +
    `<tr class="update js__jobguide_update_one hide"${attrs}\n\t<td colspan="9"><img src="x.png" alt=""></td>\n</tr>\n`
  );
}

/** An action: name, level, classification, cast, recast and tooltip. */
export function actionRow(r: RowSpec): string {
  return (
    marks(r) +
    `<tr id="${r.id}">\n` +
    `\t<td class="skill"><div class="skill__wrapper"><p>\n\t\t<strong>${r.name ?? ""}</strong>\n\t</p></div></td>\n` +
    (r.level === undefined ? "" : `\t<td class="jobclass"><div class="jobclass__wrapper"><p>Lv. ${r.level}</p></div></td>\n`) +
    `\t<td class="classification">Ability</td>\n` +
    `\t<td class="cast">Instant</td>\n` +
    `\t<td class="recast">${r.recast ?? "-"}</td>\n` +
    `\t<td class="cost">-</td>\n` +
    (r.content === undefined ? "" : `\t<td class="content">\n\t\t${r.content}\n\t</td>\n`) +
    `</tr>\n`
  );
}

/** A trait: name, level and tooltip, no recast. */
export function traitRow(r: RowSpec): string {
  return (
    marks(r) +
    `<tr id="${r.id}">\n` +
    `\t<td class="skill"><p><strong>${r.name ?? ""}</strong></p></td>\n` +
    `\t<td class="jobclass"><p>Lv. ${r.level}</p></td>\n` +
    `\t<td class="content">\n\t\t${r.content ?? ""}\n\t</td>\n` +
    `</tr>\n`
  );
}

/** A page of sections, each a heading and a table of rows. */
export function guidePage(sections: { anchor: string; rows: string[] }[]): string {
  return (
    `<!DOCTYPE html><html><body>\n` +
    sections
      .map((s) => `<h3 class="job__sub_title" id="${s.anchor}">Section</h3>\n<table class="job__table">\n${s.rows.join("")}</table>\n`)
      .join("") +
    `</body></html>\n`
  );
}

export const DAMNATION = {
  id: "pve_action__31",
  name: "Damnation",
  level: 92,
  recast: "120s",
  content:
    "Reduces damage taken by 40% and delivers an attack with a potency of 55 every time you suffer physical damage.<br>Duration: 15s<br>Primeval Impulse Effect: Healing over time<br>Cure Potency: 300<br>Duration: 15s",
};
