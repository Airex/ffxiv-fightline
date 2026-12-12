import { Injectable, EventEmitter, Output } from '@angular/core';
import { Observable } from "rxjs";

/** How a sign-in with Google ended: signed in, or the Google account has no account here yet. */
export type GoogleSignInOutcome = "signedIn" | "registrationRequired";

export interface IAuthenticationService {
  usernameChanged: EventEmitter<void>;
  authenticatedChanged: EventEmitter<void>;
  login(username: string, password: string): Observable<any>;
  /** Signs in the account linked to the Google account of the credential. */
  loginWithGoogle(credential: string): Observable<GoogleSignInOutcome>;
  /** Makes an account with the name for the Google account of the credential, and signs it in. */
  registerWithGoogle(credential: string, username: string): Observable<void>;
  /** Links the Google account of the credential to the account signed in. */
  linkGoogle(credential: string): Observable<void>;
  logout(): Observable<any>;
  /**
   * Deletes the account signed in, with its plans, boss templates and catalogs of boss attacks, then signs out.
   * @param confirm the user name typed again: the server deletes nothing without it.
   */
  deleteAccount(confirm: string): Observable<void>;
  authenticated: boolean;
  username: string;
}
