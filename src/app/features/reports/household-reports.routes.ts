import type { Routes } from "@angular/router";
import { HouseholdReportsPageComponent } from "./household-reports-page.component";
import { HouseholdReportsState } from "./household-reports-state.service";
import { REPORTS_TEXTS } from "./reports-texts";

export const HOUSEHOLD_REPORTS_ROUTES: Routes = [
    {
        path: "",
        pathMatch: "full",
        title: REPORTS_TEXTS.routeTitles.householdReports,
        component: HouseholdReportsPageComponent,
        providers: [HouseholdReportsState],
    },
    { path: "**", redirectTo: "" },
];

export default HOUSEHOLD_REPORTS_ROUTES;
