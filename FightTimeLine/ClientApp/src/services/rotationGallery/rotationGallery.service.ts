import { HttpClient } from "@angular/common/http";
import { Inject, Injectable } from "@angular/core";
import { Observable } from "rxjs";
import type {
  PublishedRotation, PublishedRotationData, PublishRotationRequest, RotationGalleryPage, RotationGalleryQuery, RotationJobCount,
} from "../../core/RotationGallery";
import { IRotationGalleryService } from "./rotationGallery.service-interface";

@Injectable()
export class RotationGalleryService implements IRotationGalleryService {
  constructor(
    private httpClient: HttpClient,
    @Inject("BASE_URL") private basePath: string
  ) {}

  // as FightsService: the header has the token of this site sent, when there is one
  private readonly options = { headers: { fightService: "true" } };

  list(query: RotationGalleryQuery, page: number): Observable<RotationGalleryPage> {
    return this.httpClient.get<RotationGalleryPage>(this.path("list"), {
      ...this.options,
      params: {
        list: query.list,
        ...(query.job ? { job: query.job } : {}),
        ...(query.q ? { q: query.q } : {}),
        sort: query.sort,
        page: String(page),
      },
    });
  }

  jobs(): Observable<RotationJobCount[]> {
    return this.httpClient.get<RotationJobCount[]>(this.path("jobs"), this.options);
  }

  get(id: string): Observable<PublishedRotationData> {
    return this.httpClient.get<PublishedRotationData>(this.item(id), this.options);
  }

  publish(request: PublishRotationRequest): Observable<PublishedRotation> {
    return this.httpClient.post<PublishedRotation>(this.path("publish"), request, this.options);
  }

  unpublish(id: string, reason?: string): Observable<void> {
    return this.httpClient.post<void>(this.item(id) + "/unpublish", reason ? { reason } : {}, this.options);
  }

  like(id: string, on: boolean): Observable<{ likes: number; liked: boolean }> {
    return this.httpClient.post<{ likes: number; liked: boolean }>(this.item(id) + "/like", { on }, this.options);
  }

  bookmark(id: string, on: boolean): Observable<{ bookmarked: boolean }> {
    return this.httpClient.post<{ bookmarked: boolean }>(this.item(id) + "/bookmark", { on }, this.options);
  }

  seen(id: string): Observable<void> {
    return this.httpClient.post<void>(this.item(id) + "/seen", null, this.options);
  }

  complain(id: string, reason: string): Observable<void> {
    return this.httpClient.post<void>(this.item(id) + "/report", { reason }, this.options);
  }

  private path(name: string): string {
    return this.basePath + "api/rotations/" + name;
  }

  private item(id: string): string {
    return this.path("item/" + encodeURIComponent(id));
  }
}
