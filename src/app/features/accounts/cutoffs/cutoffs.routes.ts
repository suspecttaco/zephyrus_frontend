import type { Routes } from "@angular/router";
import { writeAccessGuard } from "../accounts.guards";
import { unsavedPaymentChangesGuard } from "./cutoffs.guards";
import { CutoffsPageComponent } from "./cutoffs-page.component";
import { CUTOFF_TEXTS } from "./cutoffs-texts";
import { PaymentFormPageComponent } from "./payment-form-page.component";

const { routeTitles } = CUTOFF_TEXTS;

const routes: Routes = [
    { path: "", pathMatch: "full", title: routeTitles.list, component: CutoffsPageComponent },
    {
        path: ":id/pagar",
        title: routeTitles.pay,
        component: PaymentFormPageComponent,
        canActivate: [writeAccessGuard],
        canDeactivate: [unsavedPaymentChangesGuard],
    },
    // El ciclo de la tarjeta vive en el detalle de la cuenta; la redirección conserva `corte`, `vista` y `pagina`.
    { path: ":id", pathMatch: "full", redirectTo: "/cuentas/:id" },
];

export default routes;
