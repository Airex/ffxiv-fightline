import { HttpErrorResponse, HttpHandler, HttpRequest, HttpResponse } from "@angular/common/http";
import { firstValueFrom, Observable, of, throwError } from "rxjs";
import { JwtInterceptor } from "./jwtInterceptor";
import { LocalStorageService } from "../services/LocalStorageService";
import { UserStorageService } from "../services/UserStorageService";
import { tokenFor } from "../testing/tokens";

describe("JwtInterceptor", () => {
  const token = tokenFor({ sub: "Alice", exp: Math.floor(Date.now() / 1000) + 3600 });
  let storage: UserStorageService;
  let sent: HttpRequest<unknown>[];

  const handler = (answer: () => Observable<any>): HttpHandler => ({
    handle: (request: HttpRequest<unknown>) => {
      sent.push(request);
      return answer();
    }
  });

  const fightServiceRequest = () =>
    new HttpRequest("GET", "/api/data/list", { headers: undefined }).clone({ setHeaders: { fightService: "true" } });

  beforeEach(() => {
    localStorage.clear();
    sent = [];
    storage = new UserStorageService(new LocalStorageService());
    storage.set({ username: "Alice", token });
  });

  it("sends the token with requests of the fight service", async () => {
    await firstValueFrom(new JwtInterceptor(storage).intercept(fightServiceRequest(), handler(() => of(new HttpResponse()))));

    expect(sent[0].headers.get("Authorization")).toBe("Bearer " + token);
  });

  it("sends no token with other requests", async () => {
    await firstValueFrom(new JwtInterceptor(storage).intercept(new HttpRequest("GET", "/other"), handler(() => of(new HttpResponse()))));

    expect(sent[0].headers.has("Authorization")).toBe(false);
  });

  it("signs out when the server refuses the token", async () => {
    const refused = new HttpErrorResponse({ status: 401 });

    await expect(firstValueFrom(new JwtInterceptor(storage)
      .intercept(fightServiceRequest(), handler(() => throwError(() => refused))))).rejects.toBe(refused);

    expect(storage.user).toBeNull();
  });

  it("keeps the user signed in on other errors", async () => {
    const failed = new HttpErrorResponse({ status: 500 });

    await expect(firstValueFrom(new JwtInterceptor(storage)
      .intercept(fightServiceRequest(), handler(() => throwError(() => failed))))).rejects.toBe(failed);

    expect(storage.user?.username).toBe("Alice");
  });

  it("keeps the user signed in when a request sent without a token is refused", async () => {
    const refused = new HttpErrorResponse({ status: 401 });

    await expect(firstValueFrom(new JwtInterceptor(storage)
      .intercept(new HttpRequest("POST", "/api/google/signin", {}), handler(() => throwError(() => refused))))).rejects.toBe(refused);

    expect(storage.user?.username).toBe("Alice");
  });
});
