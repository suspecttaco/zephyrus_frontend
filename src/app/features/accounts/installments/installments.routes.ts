import type { Routes } from "@angular/router";
import { writeAccessGuard } from "../accounts.guards";
import { InstallmentDetailPageComponent } from "./installment-detail-page.component";
import { InstallmentFormPageComponent } from "./installment-form-page.component";
import { unsavedInstallmentChangesGuard } from "./installments.guards";
import { InstallmentsPageComponent } from "./installments-page.component";
import { INSTALLMENT_TEXTS } from "./installments-texts";

const { routeTitles } = INSTALLMENT_TEXTS;

const routes: Routes = [
    { path: "", pathMatch: "full", title: routeTitles.list, component: InstallmentsPageComponent },
    {
        path: "nueva",
        title: routeTitles.create,
        component: InstallmentFormPageComponent,
        canActivate: [writeAccessGuard],
        canDeactivate: [unsavedInstallmentChangesGuard],
    },
    { path: ":id", title: routeTitles.detail, component: InstallmentDetailPageComponent },
];

export default routes;
