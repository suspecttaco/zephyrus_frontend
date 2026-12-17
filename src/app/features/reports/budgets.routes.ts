import type { Routes } from "@angular/router";
import { BudgetFormPageComponent } from "./budget-form-page.component";
import { BudgetsPageComponent } from "./budgets-page.component";
import { BudgetsState } from "./budgets-state.service";
import { budgetWriteGuard, unsavedBudgetGuard } from "./budgets.guards";
import { REPORTS_TEXTS } from "./reports-texts";

const { routeTitles } = REPORTS_TEXTS;

export const BUDGETS_ROUTES: Routes = [
    {
        path: "",
        pathMatch: "full",
        title: routeTitles.budgets,
        component: BudgetsPageComponent,
        providers: [BudgetsState],
    },
    {
        path: "nuevo",
        title: routeTitles.newBudget,
        component: BudgetFormPageComponent,
        canActivate: [budgetWriteGuard],
        canDeactivate: [unsavedBudgetGuard],
    },
    { path: "**", redirectTo: "" },
];

export default BUDGETS_ROUTES;
