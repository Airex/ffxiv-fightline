import { ApplicationConfig, ErrorHandler, Injectable, provideZoneChangeDetection } from "@angular/core";
import { HTTP_INTERCEPTORS, provideHttpClient, withInterceptorsFromDi, withXhr } from "@angular/common/http";
import { provideAnimationsAsync } from "@angular/platform-browser/animations/async";
import { provideRouter, RouteReuseStrategy, withRouterConfig } from "@angular/router";
import { provideTranslateLoader, provideTranslateService } from "@ngx-translate/core";
import { provideNzDateFnsAdapter } from "ng-zorro-antd/core/time";
import { NZ_I18N, de_DE, en_US, fr_FR, ja_JP, zh_CN } from "ng-zorro-antd/i18n";
import { NzModalService } from "ng-zorro-antd/modal";
import * as Sentry from "@sentry/browser";
import { JwtInterceptor } from "../interceptors/jwtInterceptor";
import { ServicesModuleComponents } from "../services/index";
import { environment } from "../environments/environment";
import { routes } from "./app.routes";
import { PageReuseStrategy } from "./pageReuse";
import { BundledTranslateLoader } from "./translationLoader";

Sentry.init({
  dsn: "https://aa772d49f3bb4a33851f765d5d5f2d86@sentry.io/1407389",
  enabled: environment.production,
});

@Injectable()
export class SentryErrorHandler implements ErrorHandler {
  handleError(error) {
    Sentry.captureException(error.originalError || error);
    throw error;
  }
}

export function getBaseUrl() {
  return environment.baseUrl;
}

function zorroLocale() {
  switch (localStorage.getItem("lang")) {
    case "fr":
      return fr_FR;
    case "de":
      return de_DE;
    case "jp":
    case "ja":
      return ja_JP;
    case "zh":
    case "cn":
      return zh_CN;
    default:
      return en_US;
  }
}

export const appConfig: ApplicationConfig = {
  providers: [
    provideZoneChangeDetection(),
    provideRouter(routes, withRouterConfig({ urlUpdateStrategy: "eager" })),
    // the table page is made anew for another plan or table (see app.routes.ts)
    { provide: RouteReuseStrategy, useClass: PageReuseStrategy },
    // loads the animation engine after the first render, not in the main bundle
    provideAnimationsAsync(),
    provideHttpClient(withXhr(), withInterceptorsFromDi()),
    { provide: HTTP_INTERCEPTORS, useClass: JwtInterceptor, multi: true },
    { provide: "BASE_URL", useFactory: getBaseUrl },
    { provide: "FFLogs_URL", useValue: "https://www.fflogs.com:443/" },
    { provide: "FFLogs_API_KEY", useValue: "66bfc666827c9b668f4daa87d019e714" },
    { provide: ErrorHandler, useClass: SentryErrorHandler },
    { provide: NZ_I18N, useFactory: zorroLocale },
    // NzModalModule provided it before: DialogService needs it at the root
    NzModalService,
    ...ServicesModuleComponents,
    provideTranslateService({
      // part of the build, so a release's texts are never taken from an old cached copy
      loader: provideTranslateLoader(BundledTranslateLoader),
    }),
    provideNzDateFnsAdapter(),
  ],
};
