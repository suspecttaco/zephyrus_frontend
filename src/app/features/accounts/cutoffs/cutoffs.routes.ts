import type { Routes } from "@angular/router";
import { writeAccessGuard } from "../accounts.guards";
import { unsavedPaymentChangesGuard } from "./cutoffs.guards";
import { CutoffsPageComponent } from "./cutoffs-page.component";
import { CUTOFF_TEXTS } from "./cutoffs-texts";
import { CyclePageComponent } from "./cycle-page.component";
import { PaymentFormPageComponent } from "./payment-form-page.component";

const { routeTitles } = CUTOFF_TEXTS;

const routes: Routes = [
    { path: "", pathMatch: "full", title: routeTitles.list, component: CutoffsPageComponent },
    { path: ":id", title: routeTitles.cycle, component: CyclePageComponent },
    {
        path: ":id/pagar",
        title: routeTitles.pay,
        component: PaymentFormPageComponent,
        canActivate: [writeAccessGuard],
        canDeactivate: [unsavedPaymentChangesGuard],
    },
];

export default routes;
