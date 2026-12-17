import type { Routes } from "@angular/router";
import { ListDetailPageComponent } from "./list-detail-page.component";
import { ListsPageComponent } from "./lists-page.component";
import { ListState, ListsState } from "./shopping-state.service";
import { SHOPPING_TEXTS } from "./shopping-texts";

export const SHOPPING_ROUTES: Routes = [
    {
        path: "",
        pathMatch: "full",
        title: SHOPPING_TEXTS.routeTitles.lists,
        component: ListsPageComponent,
        providers: [ListsState],
    },
    {
        path: ":id",
        title: SHOPPING_TEXTS.routeTitles.detail,
        component: ListDetailPageComponent,
        providers: [ListState],
    },
    { path: "**", redirectTo: "" },
];

export default SHOPPING_ROUTES;
