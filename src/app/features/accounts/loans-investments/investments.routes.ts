import type { Routes } from "@angular/router";
import { InvestmentDetailPageComponent } from "./investment-detail-page.component";
import { InvestmentDetailState } from "./investment-detail-state.service";
import { InvestmentFormPageComponent } from "./investment-form-page.component";
import { InvestmentsListPageComponent } from "./investments-list-page.component";
import { InvestmentsListState } from "./investments-list-state.service";
import { investmentCreateGuard, unsavedInvestmentGuard } from "./loans-investments.guards";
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
        title: routeTitles.newInvestment,
        component: InvestmentFormPageComponent,
        canActivate: [investmentCreateGuard],
        canDeactivate: [unsavedInvestmentGuard],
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
