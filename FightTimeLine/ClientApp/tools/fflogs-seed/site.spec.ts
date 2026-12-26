import { PublishRotationRequest } from "../../src/core/RotationGallery";
import { SiteClient, SiteError } from "./site";

/* The published rotations of an account; what fflogs-seed saves is in publish.spec.ts. */

const answer = (status: number, body?: unknown) =>
  ({
    status,
    ok: status >= 200 && status < 300,
    text: async () => (body === undefined ? "" : JSON.stringify(body)),
  }) as unknown as Response;

async function signedIn(answers: Response[]) {
  const calls: string[] = [];
  const fetcher = (async (url: string, init: RequestInit) => {
    calls.push(`${init.method} ${url.replace("https://site.example", "")}${init.body ? " " + init.body : ""}`);
    return answers.shift();
  }) as unknown as typeof fetch;
  answers.unshift(answer(200, { token: "jwt" }));
  const client = new SiteClient("https://site.example", fetcher);
  await client.signIn("Importer", "password");
  calls.length = 0;
  return { client, calls };
}

const page = (ids: string[], total: number) => answer(200, { items: ids.map((id) => ({ id })), total, page: 0, pageSize: 2 });

describe("the published rotations of SiteClient", () => {
  it("reads every page of the account's own", async () => {
    const { client, calls } = await signedIn([page(["a", "b"], 3), page(["c"], 3)]);

    expect((await client.myPublishedRotations()).map((r) => r.id)).toEqual(["a", "b", "c"]);
    expect(calls).toEqual(["GET /api/rotations/list?list=mine&page=0", "GET /api/rotations/list?list=mine&page=1"]);
  });

  it("ends at an empty page, whatever the total says", async () => {
    const { client, calls } = await signedIn([page(["a", "b"], 5), page([], 5)]);

    expect(await client.myPublishedRotations()).toHaveLength(2);
    expect(calls).toHaveLength(2);
  });

  it("does not take an answer without a list for an account without rotations", async () => {
    const { client } = await signedIn([answer(200)]);

    await expect(client.myPublishedRotations()).rejects.toThrow("The site gave no list of published rotations");
  });

  it("reads one with its rotation, and publishes one, where the app does", async () => {
    const { client, calls } = await signedIn([answer(200, { rotation: { id: "a" }, data: "{}" }), answer(200, { id: "a" })]);

    expect((await client.publishedRotation("a")).data).toBe("{}");
    expect((await client.publishRotation({ id: "a", title: "T" } as PublishRotationRequest)).id).toBe("a");
    expect(calls).toEqual(["GET /api/rotations/item/a", 'POST /api/rotations/publish {"id":"a","title":"T"}']);
  });

  it("does not take an answer without a rotation for one", async () => {
    const { client } = await signedIn([answer(200)]);

    await expect(client.publishedRotation("a")).rejects.toThrow("The site gave no rotation");
  });

  it("tells what the server refuses a rotation for", async () => {
    const { client } = await signedIn([answer(409, { error: "limit" })]);

    const failure = await client.publishRotation({} as PublishRotationRequest).catch((error) => error);

    expect(failure).toBeInstanceOf(SiteError);
    expect(failure).toMatchObject({ message: "The site did not take it: limit", status: 409, problem: "limit" });
  });
});
