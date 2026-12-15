import type { Routes } from "@angular/router";
import { ExpenseDetailPageComponent } from "./expense-detail-page.component";
import { ExpenseFormPageComponent } from "./expense-form-page.component";
import { expenseCreateGuard, unsavedExpenseChangesGuard } from "./expenses.guards";
import { ExpensesListPageComponent } from "./expenses-list-page.component";
import { EXPENSE_TEXTS } from "./expenses-texts";

const { routeTitles } = EXPENSE_TEXTS;

const routes: Routes = [
    { path: "", pathMatch: "full", title: routeTitles.list, component: ExpensesListPageComponent },
    {
        path: "nuevo",
        title: routeTitles.create,
        component: ExpenseFormPageComponent,
        canActivate: [expenseCreateGuard],
        canDeactivate: [unsavedExpenseChangesGuard],
    },
    { path: ":id", title: routeTitles.detail, component: ExpenseDetailPageComponent },
];

export default routes;
