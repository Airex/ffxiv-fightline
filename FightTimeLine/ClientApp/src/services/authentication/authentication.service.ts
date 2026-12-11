import { Injectable, EventEmitter, Output, Inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { map, tap } from 'rxjs/operators';
import { Observable, of, } from 'rxjs';
import { GoogleSignInOutcome, IAuthenticationService } from "./authentication.service-interface";
import { User, UserStorageService } from '../UserStorageService';

/** What the server answers a sign-in with Google. */
type GoogleSignInResponse = {
  registrationRequired?: boolean;
  token?: string;
  username?: string;
};

@Injectable()
export class AuthenticationService implements IAuthenticationService {

  @Output() usernameChanged = new EventEmitter<void>();
  @Output() authenticatedChanged = new EventEmitter<void>();

  get user(): User | undefined | null {
    return this.storage.user;
  }
  constructor(
    private readonly http: HttpClient,
    @Inject("BASE_URL") private basePath: string,
    private readonly storage: UserStorageService) {
    // the token expired: the user is signed out, as by logout()
    this.storage.expired.subscribe(() => {
      this.authenticatedChanged.emit();
      this.usernameChanged.emit();
    });
  }

  login(username: string, password: string): Observable<any> {
    return this.http.post<any>(this.basePath + 'api/token/createtoken', { username, password })
      .pipe(map((res: any) => {
        // login successful if there's a jwt token in the response
        if (res && res.token) {
          this.signedIn(username, res.token);
        } else {
          return this.logout();
        }
      }));
  }

  loginWithGoogle(credential: string): Observable<GoogleSignInOutcome> {
    return this.http.post<GoogleSignInResponse>(this.basePath + 'api/google/signin', { credential })
      .pipe(map((res) => {
        if (res?.registrationRequired) {
          return "registrationRequired";
        }
        this.signedInFrom(res);
        return "signedIn";
      }));
  }

  registerWithGoogle(credential: string, username: string): Observable<void> {
    return this.http.post<GoogleSignInResponse>(this.basePath + 'api/google/register', { credential, username })
      .pipe(map((res) => this.signedInFrom(res)));
  }

  linkGoogle(credential: string): Observable<void> {
    // the "fightService" header has the token of this site sent: the account to link to
    return this.http.post<void>(this.basePath + 'api/google/link', { credential }, { headers: { fightService: "true" } });
  }

  deleteAccount(confirm: string): Observable<void> {
    // the "fightService" header has the token of this site sent: the account to delete
    return this.http.post<unknown>(this.basePath + 'api/users/deleteAccount', { confirm }, { headers: { fightService: "true" } })
      .pipe(
        tap(() => this.logout()),
        map(() => undefined));
  }

  logout(): Observable<any> {
    // remove user from local storage to log user out
    this.storage.clear();
    this.authenticatedChanged.emit();
    this.usernameChanged.emit();
    return of(null);
  }

  get authenticated(): boolean {
    return !!this.user;
  }

  get username(): string {
    return this.user?.username || undefined;
  }

  private signedInFrom(res: GoogleSignInResponse | null): void {
    if (!res?.token || !res.username) {
      throw new Error("The server did not sign in");
    }
    // the server says the name: a Google credential does not carry it
    this.signedIn(res.username, res.token);
  }

  private signedIn(username: string, token: string): void {
    // store username and jwt token in local storage to keep user logged in between page refreshes
    this.storage.set({ username, token });
    this.authenticatedChanged.emit();
    this.usernameChanged.emit();
  }
}
