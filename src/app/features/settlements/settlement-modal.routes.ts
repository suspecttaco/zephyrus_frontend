import type { Routes } from "@angular/router";
import { modalLeaveGuard } from "@app/shared/modal/modal-leave.guard";
import type { ModalRouteData } from "@app/shared/modal/modal-route-host.component";
import { SETTLEMENT_DISCARD_TEXTS } from "./settlement-discard-texts";
import { settlementWriteGuard } from "./settlements.guards";

const loadHost = () => import("@app/shared/modal/modal-route-host.component").then((m) => m.ModalRouteHostComponent);
const loadForm = () => import("./settlement-form-dialog.component").then((m) => m.SettlementFormDialogComponent);

const data = { modal: { load: loadForm, size: "xl", discard: SETTLEMENT_DISCARD_TEXTS } satisfies ModalRouteData };

// El par (`de`, `a`), el monto sugerido y el modo viajan como parámetros de matriz del segmento.
const routes: Routes = [
    {
        path: "nueva",
        loadComponent: loadHost,
        canActivate: [settlementWriteGuard],
        canDeactivate: [modalLeaveGuard],
        data,
    },
];

export default routes;
