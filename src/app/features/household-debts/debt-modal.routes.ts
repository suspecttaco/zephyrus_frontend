import type { Routes } from "@angular/router";
import { modalLeaveGuard } from "@app/shared/modal/modal-leave.guard";
import type { ModalRouteData } from "@app/shared/modal/modal-route-host.component";
import { DEBT_DISCARD_TEXTS } from "./debt-discard-texts";
import { debtWriteGuard } from "./debts.guards";

const loadHost = () => import("@app/shared/modal/modal-route-host.component").then((m) => m.ModalRouteHostComponent);
const loadForm = () => import("./household-debt-form-dialog.component").then((m) => m.HouseholdDebtFormDialogComponent);

const data = { modal: { load: loadForm, size: "xl", discard: DEBT_DISCARD_TEXTS } satisfies ModalRouteData };

// El gasto y el deudor sugeridos viajan como parámetros de matriz del segmento.
const routes: Routes = [
    {
        path: "nueva",
        loadComponent: loadHost,
        canActivate: [debtWriteGuard],
        canDeactivate: [modalLeaveGuard],
        data,
    },
];

export default routes;
