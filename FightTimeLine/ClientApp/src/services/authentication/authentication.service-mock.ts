import { Injectable, EventEmitter, Output } from '@angular/core';
import { Observable, of } from 'rxjs';
import { GoogleSignInOutcome, IAuthenticationService } from "./authentication.service-interface";

@Injectable()
export class AuthenticationMockService implements IAuthenticationService {

  @Output() usernameChanged = new EventEmitter<void>();
  @Output() authenticatedChanged = new EventEmitter<void>();

  userName = "Dummy";

  login(username: string, password: string): Observable<any> {
    this.userName = username;
    this.authenticatedChanged.emit();
    this.usernameChanged.emit();
    return of(null);
  }

  // in development every Google account is signed in, as "Google user"
  loginWithGoogle(credential: string): Observable<GoogleSignInOutcome> {
    this.login("Google user", null);
    return of("signedIn");
  }

  registerWithGoogle(credential: string, username: string): Observable<void> {
    this.login(username, null);
    return of(undefined);
  }

  linkGoogle(credential: string): Observable<void> {
    return of(undefined);
  }

  // in development the account is only signed out: the mock has nothing stored to delete
  deleteAccount(confirm: string): Observable<void> {
    if (confirm !== this.userName) {
      throw new Error("The name does not match");
    }
    this.logout();
    return of(undefined);
  }

  logout(): Observable<any> {
    // remove user from local storage to log user out
    this.userName = null;
    this.authenticatedChanged.emit();
    this.usernameChanged.emit();
    return of(null);
  }

  get authenticated(): boolean {
    return this.username != null;
  }
  get username(): string {
    return this.userName;
  }
}
