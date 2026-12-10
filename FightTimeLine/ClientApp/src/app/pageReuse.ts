import { Injectable } from "@angular/core";
import { ActivatedRouteSnapshot, BaseRouteReuseStrategy, Params } from "@angular/router";

/**
 * Route data: whether the page on the screen can stay for the route the router goes to. Without
 * it the page stays as long as the route is the same, whatever its parameters.
 */
export const REUSE_PAGE = "reusePage";

export type ReusePage = (future: ActivatedRouteSnapshot, current: ActivatedRouteSnapshot) => boolean;

/** The same values for the same names. */
export function sameParams(a: Params, b: Params): boolean {
  const keys = new Set([...Object.keys(a || {}), ...Object.keys(b || {})]);
  return [...keys].every((k) => a?.[k] === b?.[k]);
}

/**
 * A page that loads one plan when it starts, as the table page does, cannot take another one:
 * its route says when it is made anew.
 */
@Injectable()
export class PageReuseStrategy extends BaseRouteReuseStrategy {
  override shouldReuseRoute(future: ActivatedRouteSnapshot, current: ActivatedRouteSnapshot): boolean {
    if (!super.shouldReuseRoute(future, current)) {
      return false;
    }
    const reuse = future.routeConfig?.data?.[REUSE_PAGE] as ReusePage | undefined;
    return reuse ? reuse(future, current) : true;
  }
}

/**
 * A table stays only for the same plan in the same table. A new plan is always a page of its
 * own: its link stays /table/new/… for the router after the page took the plan's address.
 */
export const reuseTable: ReusePage = (future, current) =>
  future.params["fightId"] !== "new" && sameParams(future.params, current.params);

/** A plan made from a report is always a new page, even for the report that made the last one. */
export const neverReuse: ReusePage = () => false;
