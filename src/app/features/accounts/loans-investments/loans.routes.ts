import type { Routes } from "@angular/router";
import { LoanDetailPageComponent } from "./loan-detail-page.component";
import { LoanDetailState } from "./loan-detail-state.service";
import { LoanFormPageComponent } from "./loan-form-page.component";
import { LoansListPageComponent } from "./loans-list-page.component";
import { LoansListState } from "./loans-list-state.service";
import { loanWriteGuard, unsavedLoanGuard } from "./loans-investments.guards";
import { LI_TEXTS } from "./loans-investments-texts";

const { routeTitles } = LI_TEXTS;

export const LOANS_ROUTES: Routes = [
    {
        path: "",
        pathMatch: "full",
        title: routeTitles.loans,
        component: LoansListPageComponent,
        providers: [LoansListState],
    },
    {
        path: "nuevo",
        title: routeTitles.newLoan,
        component: LoanFormPageComponent,
        canActivate: [loanWriteGuard],
        canDeactivate: [unsavedLoanGuard],
    },
    { path: ":id", title: routeTitles.loan, component: LoanDetailPageComponent, providers: [LoanDetailState] },
    { path: "**", redirectTo: "" },
];

export default LOANS_ROUTES;
