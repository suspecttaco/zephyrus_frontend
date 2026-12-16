import type { Routes } from "@angular/router";
import { DebtDetailPageComponent } from "./debt-detail-page.component";
import { DebtFormPageComponent } from "./debt-form-page.component";
import { debtWriteGuard, unsavedDebtGuard } from "./debts.guards";
import { DebtsPageComponent } from "./debts-page.component";
import { DEBT_TEXTS } from "./debts-texts";

const { routeTitles } = DEBT_TEXTS;

export const DEBTS_ROUTES: Routes = [
    { path: "", pathMatch: "full", title: routeTitles.list, component: DebtsPageComponent },
    {
        path: "nueva",
        title: routeTitles.form,
        component: DebtFormPageComponent,
        canActivate: [debtWriteGuard],
        canDeactivate: [unsavedDebtGuard],
    },
    { path: ":id", title: routeTitles.detail, component: DebtDetailPageComponent },
    { path: "**", redirectTo: "" },
];

export default DEBTS_ROUTES;
