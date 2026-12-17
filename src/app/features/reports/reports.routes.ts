import type { Routes } from "@angular/router";
import { ReportsPageComponent } from "./reports-page.component";
import { ReportsState } from "./reports-state.service";
import { REPORTS_TEXTS } from "./reports-texts";

export const REPORTS_ROUTES: Routes = [
    {
        path: "",
        pathMatch: "full",
        title: REPORTS_TEXTS.routeTitles.reports,
        component: ReportsPageComponent,
        providers: [ReportsState],
    },
    { path: "**", redirectTo: "" },
];

export default REPORTS_ROUTES;
