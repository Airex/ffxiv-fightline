import type { RotationDoc } from "./Rotation/model";
import {
  changedSincePublished, DEFAULT_ROTATION_QUERY, formatPreview, formatRotationQuery, hasRotationFilters, parsePreview, parseRotationQuery,
  previewIconUrl, publishedIdOf, publishedRotationCopy, publishedRotationLink, publishRotationFailureOf, rotationTooLarge,
} from "./RotationGallery";

const ID = "0123456789abcdef0123456789abcdef";

const docOf = (): RotationDoc => ({
  v: 1, job: "DRK", name: "Mine", prepull: [{ a: 7393, at: -3 }], steps: [{ a: 3617 }, { a: 3623, t: 2.5 }], loopStart: 2,
  settings: {
    fight: 600, stats: { speed: 420 } as never, gear: { page: "bis|drk|current", set: 0, name: "2.50" }, partyBonus: true, lock: 0.5,
    targets: 1, potion: 1, party: [], downtime: [],
  },
  fromPrivateReport: true,
});

describe("the published copy of a rotation", () => {
  it("has the title for its name, and neither the link of the gear set nor the mark of a private report", () => {
    const doc = docOf();
    const before = JSON.stringify(doc);
    const copy = publishedRotationCopy(doc, "  Standard opener ");

    expect(copy.name).toBe("Standard opener");
    expect("fromPrivateReport" in copy).toBe(false);
    expect("gear" in copy.settings).toBe(false);
    expect(copy.settings.stats).toEqual(doc.settings.stats);
    expect(copy.steps).toEqual(doc.steps);
    expect(copy.prepull).toEqual(doc.prepull);
    // the rotation of the planner stays as it is
    expect(JSON.stringify(doc)).toBe(before);
  });

  it("has changed when publishing now would change it", () => {
    const doc = docOf();
    const data = JSON.stringify(publishedRotationCopy(doc, "Title"));
    expect(changedSincePublished(doc, "Title", data)).toBe(false);
    // what is left out of a copy changes nothing, nor does the order of the keys
    expect(changedSincePublished({ ...doc, name: "Another", fromPrivateReport: undefined }, "Title", data)).toBe(false);
    const { v, ...rest } = JSON.parse(data);
    expect(changedSincePublished(doc, "Title", JSON.stringify({ ...rest, v }))).toBe(false);

    expect(changedSincePublished(doc, "Another title", data)).toBe(true);
    expect(changedSincePublished({ ...doc, steps: doc.steps.slice(1) }, "Title", data)).toBe(true);
    expect(changedSincePublished({ ...doc, settings: { ...doc.settings, fight: 300 } }, "Title", data)).toBe(true);
  });

  it("has the notes and the notes on the abilities, and has changed when only they did", () => {
    const base = docOf();
    const doc: RotationDoc = {
      ...base, notes: "## Why", steps: [{ a: 3617, n: "start" }, base.steps[1]], prepull: [{ a: 7393, at: -3, n: "early" }],
    };
    const copy = publishedRotationCopy(doc, "Title");
    expect([copy.notes, copy.steps[0].n, copy.prepull[0].n]).toEqual(["## Why", "start", "early"]);

    const data = JSON.stringify(copy);
    expect(changedSincePublished(doc, "Title", data)).toBe(false);
    expect(changedSincePublished({ ...doc, notes: "## Why not" }, "Title", data)).toBe(true);
    expect(changedSincePublished({ ...doc, notes: undefined }, "Title", data)).toBe(true);
    expect(changedSincePublished({ ...doc, steps: base.steps }, "Title", data)).toBe(true);
  });

  it.each(["", "not json", "null", "[]", "{}", '{"name":"x"}'])("counts a copy that cannot be read as changed: %s", (data) => {
    expect(changedSincePublished(docOf(), "Title", data)).toBe(true);
  });

  it("is too large above 512 KB, counted in bytes", () => {
    expect(rotationTooLarge({ data: "x".repeat(512 * 1024) })).toBe(false);
    expect(rotationTooLarge({ data: "x".repeat(512 * 1024 + 1) })).toBe(true);
    expect(rotationTooLarge({ data: "開".repeat(200 * 1024) })).toBe(true);
  });
});

describe("the link of a published rotation", () => {
  it("is the one of its page", () => {
    expect(publishedRotationLink(ID, "https://site")).toBe("https://site/rotations/" + ID);
  });

  it("names it after #p= in the planner's address, as 32 hex digits or a GUID", () => {
    expect(publishedIdOf("#p=" + ID)).toBe(ID);
    expect(publishedIdOf("#x=1&p=" + ID + "&y=2")).toBe(ID);
    expect(publishedIdOf("#p=01234567-89ab-cdef-0123-456789abcdef")).toBe("01234567-89ab-cdef-0123-456789abcdef");
  });

  it.each(["", "#", "#p=", "#p=xyz", "#p=" + ID + "0", "#p=" + ID.slice(1), "#p=../" + ID, "#r=" + ID, "#up=" + ID])("names none in %s", (hash) => {
    expect(publishedIdOf(hash)).toBeNull();
  });
});

describe("the preview of a published rotation", () => {
  const ICON = "Dark%20Knight/pve_Hard%20Slash.png";
  const text = (change: object = {}) => JSON.stringify({ v: 1, before: [[ICON, -0.7, 0]], steps: [[ICON, 1], [ICON, 0]], ...change });

  it("comes back as it was written", () => {
    const preview = {
      before: [{ icon: "Medicine/22447_Strength.png", at: -30, gcd: false }, { icon: ICON, at: 0, gcd: true }],
      steps: [{ icon: ICON, gcd: true }, { icon: "tank/tank_Rampart.png", gcd: false }],
    };
    expect(parsePreview(formatPreview(preview))).toEqual(preview);
    expect(parsePreview(text())).toEqual({ before: [{ icon: ICON, at: -0.7, gcd: false }], steps: [{ icon: ICON, gcd: true }, { icon: ICON, gcd: false }] });
    expect(previewIconUrl(ICON)).toBe("/assets/images/ffhqicons/Dark%20Knight/pve_Hard%20Slash.png");
    // the limits themselves fit
    const full = text({ before: Array(20).fill([ICON, -1, 0]), steps: Array(90).fill([ICON, 1]) });
    expect(parsePreview(full).steps).toHaveLength(90);
  });

  it.each([
    ["not JSON", "{"],
    ["no text", null],
    ["no object", "[]"],
    ["another version", text({ v: 2 })],
    ["something else in it", text({ more: 1 })],
    ["no steps", text({ steps: [] })],
    ["steps that are no list", text({ steps: "x" })],
    ["21 before the pull", text({ before: Array(21).fill([ICON, -1, 0]) })],
    ["91 steps", text({ steps: Array(91).fill([ICON, 1]) })],
    ["a kind of 2", text({ steps: [[ICON, 2]] })],
    ["a kind that is no number", text({ steps: [[ICON, true]] })],
    ["a step with more in it", text({ steps: [[ICON, 1, "x"]] })],
    ["a time after the pull", text({ before: [[ICON, 1, 0]] })],
    ["a time 31 seconds before it", text({ before: [[ICON, -31, 0]] })],
    ["a time that is no number", text({ before: [[ICON, "-1", 0]] })],
    ["a text over 16000 characters", text() + " ".repeat(16000)],
  ])("is refused with %s", (_what, bad) => {
    expect(parsePreview(bad)).toBeNull();
  });

  it.each([
    "../secret.png", "a/../b.png", "a/%2E%2e/b.png", "a%2fb.png", "a%5Cb.png", "/a.png", "//evil.example/a.png", "http://evil.example/a.png",
    "a\\b.png", "a.jpg", "a.png?x=1", "a.png#x", "a b.png", "a//b.png", 'a".png', "javascript:x.png", "a.png\n", "", "a".repeat(157) + ".png", 5, null,
  ])("is refused with the icon %j", (icon) => {
    expect(parsePreview(text({ steps: [[icon, 1]] }))).toBeNull();
    expect(parsePreview(text({ before: [[icon, -1, 1]] }))).toBeNull();
  });
});

describe("the filters of the page's address", () => {
  it("go both ways", () => {
    const query = { list: "mine", job: "DRK", q: "2.5 & more", sort: "new" } as const;
    const address = formatRotationQuery(query);
    expect(address).toBe("job=DRK&list=mine&q=2.5%20%26%20more&sort=new");
    expect(parseRotationQuery("?" + address)).toEqual(query);
    expect(formatRotationQuery(DEFAULT_ROTATION_QUERY)).toBe("");
    expect(parseRotationQuery("")).toEqual(DEFAULT_ROTATION_QUERY);
  });

  it("count as not set when they are none", () => {
    expect(parseRotationQuery("list=x&job=drk&sort=dps")).toEqual(DEFAULT_ROTATION_QUERY);
    expect(parseRotationQuery("job=DRKK").job).toBe("");
    expect(parseRotationQuery("q=" + "x".repeat(200)).q).toHaveLength(80);
  });

  it("narrow the list by job and text, not by the tab and the order", () => {
    expect(hasRotationFilters({ list: "mine", job: "", q: "", sort: "new" })).toBe(false);
    expect(hasRotationFilters({ ...DEFAULT_ROTATION_QUERY, job: "DRK" })).toBe(true);
    expect(hasRotationFilters({ ...DEFAULT_ROTATION_QUERY, q: "x" })).toBe(true);
  });
});

it.each([
  [{ status: 400, error: { error: "title" } }, "title"],
  [{ status: 400, error: { error: "description" } }, "description"],
  [{ status: 400, error: { error: "job" } }, "job"],
  [{ status: 400, error: { error: "data" } }, "data"],
  [{ status: 400, error: { error: "preview" } }, "preview"],
  [{ status: 400, error: { error: "own" } }, "failed"],
  [{ status: 401 }, "signedOut"],
  [{ status: 403 }, "notOwner"],
  [{ status: 404 }, "gone"],
  [{ status: 409, error: { error: "limit" } }, "limit"],
  [{ status: 409, error: { error: "removed" } }, "removed"],
  [{ status: 409 }, "failed"],
  [{ status: 413 }, "tooLarge"],
  [{ status: 500 }, "failed"],
  [new Error("offline"), "failed"],
  [null, "failed"],
])("says why a rotation was not published: %j", (error, failure) => {
  expect(publishRotationFailureOf(error)).toBe(failure);
});
