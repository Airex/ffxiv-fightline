import { HttpClient } from "@angular/common/http";
import { InjectionToken } from "@angular/core";
import { environment } from "../../environments/environment";
import { RotationGalleryService } from "./rotationGallery.service";
import { IRotationGalleryService } from "./rotationGallery.service-interface";
import { RotationGalleryMockService } from "./rotationGallery.service-mock";

const rotationGalleryServiceFactory = (http: HttpClient, path: string): IRotationGalleryService =>
  environment.production ? new RotationGalleryService(http, path) : new RotationGalleryMockService();

export const rotationGalleryServiceToken = new InjectionToken<IRotationGalleryService>("IRotationGalleryService");

export const rotationGalleryServiceProvider = {
  provide: rotationGalleryServiceToken,
  useFactory: rotationGalleryServiceFactory,
  deps: [HttpClient, "BASE_URL"],
};
