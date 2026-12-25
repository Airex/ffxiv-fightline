import { Routes } from "@angular/router";
import { HomeComponent } from "../pages/home/home.component";
import { loadPageStyles } from "../helpers/pageStyles";
import { leaveNotes } from "./leaveNotes";
import { neverReuse, REUSE_PAGE, reuseTable } from "./pageReuse";

// the plan and the table load on demand, with the styles of their ng-zorro components:
// with them the timeline code, which home does not need
const plan = () =>
  Promise.all([import("../pages/fightline/fightline.component"), loadPageStyles()]).then(([m]) => m.FightLineComponent);
const table = () =>
  Promise.all([import("../pages/tableview/tableview.component"), loadPageStyles()]).then(([m]) => m.TableViewComponent);

// the rotation planner: its own page, with no plan behind it
const rotation = () =>
  Promise.all([import("../pages/rotation/rotation.component"), loadPageStyles()]).then(([m]) => m.RotationComponent);

// the published plans: a list, with no plan behind it
const gallery = () =>
  Promise.all([import("../pages/gallery/gallery.component"), loadPageStyles()]).then(([m]) => m.GalleryComponent);

export const routes: Routes = [
  { path: "rotation", loadComponent: rotation },
  { path: "gallery", loadComponent: gallery },
  { path: "fflogs/:code/:fight", loadComponent: plan, canDeactivate: [leaveNotes] },
  { path: "fflogs/:code", loadComponent: plan, canDeactivate: [leaveNotes] },
  { path: "boss/:boss", loadComponent: plan, canDeactivate: [leaveNotes] },
  // a new plan made from a report, in a table
  { path: "table/fflogs/:code/:fight/:template", loadComponent: table, canDeactivate: [leaveNotes], data: { [REUSE_PAGE]: neverReuse } },
  { path: "table/:fightId/:template", loadComponent: table, canDeactivate: [leaveNotes], data: { [REUSE_PAGE]: reuseTable } },
  { path: ":fightId", loadComponent: plan, canDeactivate: [leaveNotes] },
  { path: "", component: HomeComponent },
  { path: "**", redirectTo: "" },
];
