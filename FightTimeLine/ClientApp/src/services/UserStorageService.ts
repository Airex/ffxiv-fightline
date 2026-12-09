import { Injectable } from '@angular/core';
import { Subject } from 'rxjs';
import { LocalStorageService } from "./LocalStorageService";


export type User = {
  username: string;
  token: string;
};

/**
 * When the token expires, in milliseconds since 1970 as Date.now(), from its "exp" claim;
 * null when it has none or cannot be read.
 */
export function tokenExpiresAt(token: string | undefined | null): number | null {
  try {
    const payload = token?.split(".")[1];
    if (!payload) {
      return null;
    }
    // base64url, without padding
    const base64 = payload.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(payload.length / 4) * 4, "=");
    const exp = JSON.parse(atob(base64)).exp;
    return typeof exp === "number" ? exp * 1000 : null;
  } catch {
    return null;
  }
}

@Injectable({ providedIn: "root" })
export class UserStorageService {

  /** The user was signed out because the token expired or the server refused it. */
  readonly expired = new Subject<void>();

  private _user: User;
  private _expiresAt: number | null = null;

  /**
   * The user signed in, or null. A token that has expired, or that has no expiry (one issued
   * before tokens expired), signs the user out: the server would refuse it.
   */
  get user(): User | undefined | null {
    if (!this._user) {
      this.remember(this.storage.getObject<User>("currentUser"));
    }
    // a loop: the user another tab signed in meanwhile, taken instead, may have expired too
    while (this._user && (this._expiresAt === null || this._expiresAt <= this.now())) {
      this.expire(this._user.token);
    }
    return this._user;
  }
  /** The clock, for tests. */
  now: () => number = () => Date.now();

  constructor(
    private readonly storage: LocalStorageService) { }

  set(user: User) {
    this.remember(user);
    this.storage.setObject("currentUser", user);
  }

  clear() {
    // remove user from local storage to log user out
    this._user = null;
    this._expiresAt = null;
    this.storage.removeItem('currentUser');
  }

  /**
   * Signs the user out when the token is still the one kept: a request refused with an old
   * token does not sign out a user who has signed in again meanwhile, in this tab or in
   * another one (the tabs share the user kept, each has its own copy of it).
   */
  expire(token: string) {
    if (!this._user || this._user.token !== token) {
      return;
    }
    const stored = this.storage.getObject<User>("currentUser");
    if (stored?.token && stored.token !== token) {
      // another tab signed in since this one read the user: that user is taken, not removed
      this.remember(stored);
      return;
    }
    this.clear();
    // not while Angular checks the bindings that read the user
    Promise.resolve().then(() => this.expired.next());
  }

  private remember(user: User | undefined | null) {
    this._user = user;
    this._expiresAt = tokenExpiresAt(user?.token);
  }
}
