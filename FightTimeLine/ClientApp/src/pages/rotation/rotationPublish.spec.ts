import { gcdTime } from "../../core/Rotation/formulas";
import { loadRotationJob, ROTATION_JOBS } from "../../core/Rotation/jobs";
import type { RotationDoc, RotationJob } from "../../core/Rotation/model";
import { simulate } from "../../core/Rotation/simulate";
import { exampleOf } from "../../core/Rotation/testing";
import { formatPreview, parsePreview } from "../../core/RotationGallery";
import { publishRotationRequest, rotationFacts, rotationPreview } from "./rotationPublish";

describe("what a rotation is published with", () => {
  let job: RotationJob;
  let doc: RotationDoc;

  beforeAll(async () => {
    job = await loadRotationJob("DRK");
    doc = exampleOf(job);
  });

  it("has the opener as it is played: what is used before the pull with its seconds, then GCDs and oGCDs in order", () => {
    const preview = rotationPreview(job, simulate(job, doc), doc);

    expect(preview.before.map((s) => [s.at, s.gcd])).toEqual([[-3, false], [-1, true], [-0.3, false]]);
    expect(preview.before[0].icon).toBe("Dark%20Knight/pve_The%20Blackest%20Night.png");
    expect(preview.steps.map((s) => s.gcd)).toEqual(doc.steps.map((s) => job.byId.get(s.a).gcd));
    expect(preview.steps.map((s) => "/assets/images/ffhqicons/" + s.icon)).toEqual(doc.steps.map((s) => job.byId.get(s.a).icon));
    expect(parsePreview(formatPreview(preview))).toEqual(preview);
  });

  it("gives a preview the page can read for every job's openers", async () => {
    for (const name of ROTATION_JOBS) {
      const other = await loadRotationJob(name);
      other.def.openers.forEach((_, index) => {
        const rotation = exampleOf(other, index);
        const preview = rotationPreview(other, simulate(other, rotation), rotation);
        expect(preview.steps.length, name).toBeGreaterThan(0);
        expect(parsePreview(formatPreview(preview)), name).toEqual(preview);
      });
    }
  });

  it("stops at 24 GCDs", () => {
    const steps = Array.from({ length: 60 }, () => ({ a: 3617 }));
    // a loop at the end: everything before it is the opener
    const long = { ...doc, prepull: [], steps, loopStart: 50 };
    expect(rotationPreview(job, simulate(job, long), long).steps).toHaveLength(24);
  });

  it("has the numbers the planner shows, without a loop and with one", () => {
    const result = simulate(job, doc);
    expect(rotationFacts(job, result, doc)).toEqual({
      pps: result.total.pps, gcd: Math.round(gcdTime(2.5, doc.settings.stats.speed) * 100), opener: Math.round(result.end), loop: 0, buffs: false,
    });

    const looped: RotationDoc = { ...doc, loopStart: 12, settings: { ...doc.settings, party: [{ buff: "SCH.chain", first: 7 }] } };
    const played = simulate(job, looped);
    expect(rotationFacts(job, played, looped)).toMatchObject({
      opener: Math.round(played.opener.to), loop: Math.round(played.loop.period), buffs: true,
    });
    const off = { ...looped, settings: { ...looped.settings, party: [{ buff: "SCH.chain", first: 7, off: true }] } };
    expect(rotationFacts(job, simulate(job, off), off).buffs).toBe(false);
  });

  it("is sent with the copy, the title and what it is put in place of", () => {
    const own: RotationDoc = { ...doc, name: "Draft", fromPrivateReport: true };
    const request = publishRotationRequest({ title: " Standard ", description: "  " }, job, simulate(job, own), own, "abc");
    expect(request).toMatchObject({ id: "abc", title: "Standard", description: null, job: "DRK", level: 100 });
    expect(JSON.parse(request.data)).toMatchObject({ name: "Standard", job: "DRK", steps: doc.steps });
    expect(request.data).not.toContain("fromPrivateReport");
    expect(parsePreview(request.preview)).not.toBeNull();
  });
});
