import type { Routes } from "@angular/router";
import { redirectToModal } from "@app/shared";
import { InvestmentDetailPageComponent } from "./investment-detail-page.component";
import { InvestmentDetailState } from "./investment-detail-state.service";
import { InvestmentsListPageComponent } from "./investments-list-page.component";
import { InvestmentsListState } from "./investments-list-state.service";
import { LI_TEXTS } from "./loans-investments-texts";

const { routeTitles } = LI_TEXTS;

export const INVESTMENTS_ROUTES: Routes = [
    {
        path: "",
        pathMatch: "full",
        title: routeTitles.investments,
        component: InvestmentsListPageComponent,
        providers: [InvestmentsListState],
    },
    {
        path: "nueva",
        canActivate: [redirectToModal(() => ({ primary: "/inversiones", modal: "inversion/nueva" }))],
        children: [],
    },
    {
        path: ":id",
        title: routeTitles.investment,
        component: InvestmentDetailPageComponent,
        providers: [InvestmentDetailState],
    },
    { path: "**", redirectTo: "" },
];

export default INVESTMENTS_ROUTES;
