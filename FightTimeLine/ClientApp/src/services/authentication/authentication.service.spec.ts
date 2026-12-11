import { firstValueFrom, Observable, of, throwError } from "rxjs";
import { AuthenticationService } from "./authentication.service";
import { LocalStorageService } from "../LocalStorageService";
import { UserStorageService } from "../UserStorageService";
import { validTokenFor } from "../../testing/tokens";

type Post = { url: string; body: unknown; options?: { headers?: Record<string, string> } };

function setup(answer: unknown) {
  const posts: Post[] = [];
  const http = {
    post: (url: string, body: unknown, options?: Post["options"]): Observable<unknown> => {
      posts.push({ url, body, options });
      return of(answer);
    }
  } as any;
  const storage = new UserStorageService(new LocalStorageService());
  const service = new AuthenticationService(http, "/", storage);
  let changes = 0;
  service.authenticatedChanged.subscribe(() => changes++);
  return { service, storage, posts, changes: () => changes };
}

describe("AuthenticationService with Google", () => {
  beforeEach(() => localStorage.clear());

  it("signs in as the account the server names", async () => {
    const { service, posts, changes } = setup({ token: validTokenFor("Alice"), username: "Alice" });

    const outcome = await firstValueFrom(service.loginWithGoogle("credential"));

    expect(outcome).toBe("signedIn");
    expect(posts[0]).toEqual(expect.objectContaining({ url: "/api/google/signin", body: { credential: "credential" } }));
    expect(service.authenticated).toBe(true);
    expect(service.username).toBe("Alice");
    expect(changes()).toBe(1);
  });

  it("does not sign in a Google account that has no account yet", async () => {
    const { service, changes } = setup({ registrationRequired: true });

    const outcome = await firstValueFrom(service.loginWithGoogle("credential"));

    expect(outcome).toBe("registrationRequired");
    expect(service.authenticated).toBe(false);
    expect(changes()).toBe(0);
  });

  it("fails when the server gives no token", async () => {
    const { service } = setup({});

    await expect(firstValueFrom(service.loginWithGoogle("credential"))).rejects.toThrow();
    expect(service.authenticated).toBe(false);
  });

  it("signs in the account it registers", async () => {
    const { service, posts } = setup({ token: validTokenFor("Bob"), username: "Bob" });

    await firstValueFrom(service.registerWithGoogle("credential", "Bob"));

    expect(posts[0]).toEqual(expect.objectContaining({
      url: "/api/google/register", body: { credential: "credential", username: "Bob" },
    }));
    expect(service.username).toBe("Bob");
  });

  it("links with the token of the account signed in", async () => {
    const { service, storage, posts } = setup(null);
    storage.set({ username: "Alice", token: validTokenFor("Alice") });

    await firstValueFrom(service.linkGoogle("credential"));

    expect(posts[0].url).toBe("/api/google/link");
    expect(posts[0].body).toEqual({ credential: "credential" });
    // the JWT interceptor adds the token to requests with this header
    expect(posts[0].options?.headers).toEqual({ fightService: "true" });
    expect(service.username).toBe("Alice");
  });
});

describe("AuthenticationService when the token expires", () => {
  beforeEach(() => localStorage.clear());

  it("tells the page the user is signed out", async () => {
    const { service, storage, changes } = setup(null);
    const token = validTokenFor("Alice");
    storage.set({ username: "Alice", token });

    storage.expire(token);
    await new Promise((resolve) => setTimeout(resolve));

    expect(service.authenticated).toBe(false);
    expect(changes()).toBe(1);
  });
});

describe("AuthenticationService deleting the account", () => {
  beforeEach(() => localStorage.clear());

  it("sends the name typed again with the token of the account, and signs out", async () => {
    const { service, storage, posts, changes } = setup({ fights: 2, bosses: 1 });
    storage.set({ username: "Alice", token: validTokenFor("Alice") });

    await firstValueFrom(service.deleteAccount("Alice"));

    expect(posts).toEqual([{ url: "/api/users/deleteAccount", body: { confirm: "Alice" }, options: { headers: { fightService: "true" } } }]);
    expect(service.authenticated).toBe(false);
    expect(changes()).toBe(1);
  });

  it("stays signed in when the server refuses", async () => {
    const { service, storage } = setup(null);
    storage.set({ username: "Alice", token: validTokenFor("Alice") });
    (service as any).http.post = () => throwError(() => new Error("400"));

    await expect(firstValueFrom(service.deleteAccount("alice"))).rejects.toThrow();
    expect(service.authenticated).toBe(true);
  });
});
