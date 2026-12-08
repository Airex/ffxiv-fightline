import { Injectable } from '@angular/core';
import { HttpRequest, HttpHandler, HttpEvent, HttpInterceptor, HttpErrorResponse } from '@angular/common/http';
import { Observable, throwError } from 'rxjs';
import { catchError } from 'rxjs/operators';
import { UserStorageService } from '../services/UserStorageService';

@Injectable()
export class JwtInterceptor implements HttpInterceptor {
  constructor(private readonly storage: UserStorageService) { }

  intercept(request: HttpRequest<any>, next: HttpHandler): Observable<HttpEvent<any>> {
    // add authorization header with jwt token if available
    const token = request.headers.has("fightService") ? this.storage.user?.token : undefined;
    if (token) {
      request = request.clone({
        setHeaders: {
          Authorization: `Bearer ${token}`
        }
      });
    }
    return next.handle(request).pipe(
      catchError((error: unknown) => {
        // the server refused the token: it has expired, or its account is gone
        if (token && error instanceof HttpErrorResponse && error.status === 401) {
          this.storage.expire(token);
        }
        return throwError(() => error);
      }));
  }
}
