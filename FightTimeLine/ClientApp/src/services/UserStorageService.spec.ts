import { LocalStorageService } from "./LocalStorageService";
import { tokenExpiresAt, UserStorageService } from "./UserStorageService";
import { tokenFor } from "../testing/tokens";


const NOW = Date.UTC(2026, 11, 8, 12, 0, 0);
const inDays = (days: number) => Math.floor(NOW / 1000) + days * 24 * 3600;

const flush = () => new Promise((resolve) => setTimeout(resolve));

describe("tokenExpiresAt", () => {
  it("reads the expiry of a token", () => {
    expect(tokenExpiresAt(tokenFor({ sub: "Alice", exp: 1_800_000_000 }))).toBe(1_800_000_000_000);
  });

  it("reads a payload that needs base64url and padding", () => {
    // "?" and ">" encode to "_" and "-" in base64url
    expect(tokenExpiresAt(tokenFor({ sub: "??>>", exp: 1_800_000_000 }))).toBe(1_800_000_000_000);
  });

  it("is null for a token without an expiry, or one it cannot read", () => {
    expect(tokenExpiresAt(tokenFor({ sub: "Alice" }))).toBeNull();
    expect(tokenExpiresAt("not a token")).toBeNull();
    expect(tokenExpiresAt("a.%%%.c")).toBeNull();
    expect(tokenExpiresAt(undefined)).toBeNull();
  });
});

describe("UserStorageService", () => {
  let storage: UserStorageService;
  let expired: number;

  const fresh = () => {
    const s = new UserStorageService(new LocalStorageService());
    s.now = () => NOW;
    s.expired.subscribe(() => expired++);
    return s;
  };

  beforeEach(() => {
    localStorage.clear();
    expired = 0;
    storage = fresh();
  });

  it("keeps a user whose token has not expired", async () => {
    storage.set({ username: "Alice", token: tokenFor({ sub: "Alice", exp: inDays(1) }) });

    expect(fresh().user?.username).toBe("Alice");
    await flush();
    expect(expired).toBe(0);
  });

  it("signs out a user whose token has expired", async () => {
    storage.set({ username: "Alice", token: tokenFor({ sub: "Alice", exp: inDays(-1) }) });

    expect(storage.user).toBeNull();
    expect(localStorage.getItem("currentUser")).toBeNull();
    await flush();
    expect(expired).toBe(1);
  });

  it("signs out a user kept from before tokens expired", async () => {
    localStorage.setItem("currentUser", JSON.stringify({ username: "Alice", token: tokenFor({ sub: "Alice" }) }));

    expect(fresh().user).toBeNull();
    expect(localStorage.getItem("currentUser")).toBeNull();
  });

  it("signs out when the time comes, on a page left open", async () => {
    storage.set({ username: "Alice", token: tokenFor({ sub: "Alice", exp: inDays(1) }) });
    expect(storage.user).not.toBeNull();

    storage.now = () => NOW + 2 * 24 * 3600 * 1000;

    expect(storage.user).toBeNull();
  });

  it("says it signed out after the bindings that read the user are checked", async () => {
    storage.set({ username: "Alice", token: tokenFor({ sub: "Alice", exp: inDays(-1) }) });

    void storage.user;

    expect(expired).toBe(0);
    await flush();
    expect(expired).toBe(1);
  });

  it("does not sign out a user who signed in again with another token", async () => {
    const old = tokenFor({ sub: "Alice", exp: inDays(1), n: 1 });
    storage.set({ username: "Alice", token: tokenFor({ sub: "Alice", exp: inDays(1), n: 2 }) });

    storage.expire(old);

    expect(storage.user?.username).toBe("Alice");
    await flush();
    expect(expired).toBe(0);
  });

  it("signs out when the token kept is refused", async () => {
    const token = tokenFor({ sub: "Alice", exp: inDays(1) });
    storage.set({ username: "Alice", token });

    storage.expire(token);

    expect(storage.user).toBeNull();
    await flush();
    expect(expired).toBe(1);
  });
});
