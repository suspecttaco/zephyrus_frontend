import type { Routes } from "@angular/router";
import { ActivityPageComponent } from "./activity-page.component";
import { ACTIVITY_TEXTS } from "./activity-texts";

export const ACTIVITY_ROUTES: Routes = [
    { path: "", pathMatch: "full", title: ACTIVITY_TEXTS.routeTitle, component: ActivityPageComponent },
    { path: "**", redirectTo: "" },
];

export default ACTIVITY_ROUTES;
