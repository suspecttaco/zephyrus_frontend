import type { Routes } from "@angular/router";
import { NewsPageComponent } from "./news-page.component";
import { NEWS_TEXTS } from "./news-texts";

export const NEWS_ROUTES: Routes = [
    { path: "", pathMatch: "full", title: NEWS_TEXTS.routeTitle, component: NewsPageComponent },
    { path: "**", redirectTo: "" },
];

export default NEWS_ROUTES;
