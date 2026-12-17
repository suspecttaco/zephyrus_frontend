import type { Routes } from "@angular/router";
import { CategoriesPageComponent } from "./categories-page.component";
import { CategoriesState } from "./categories-state.service";
import { REPORTS_TEXTS } from "./reports-texts";

export const CATEGORIES_ROUTES: Routes = [
    {
        path: "",
        pathMatch: "full",
        title: REPORTS_TEXTS.routeTitles.categories,
        component: CategoriesPageComponent,
        providers: [CategoriesState],
    },
    { path: "**", redirectTo: "" },
];

export default CATEGORIES_ROUTES;
