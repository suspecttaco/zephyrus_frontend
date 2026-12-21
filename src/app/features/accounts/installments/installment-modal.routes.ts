import type { Routes } from "@angular/router";
import { modalLeaveGuard } from "@app/shared/modal/modal-leave.guard";
import type { ModalRouteData } from "@app/shared/modal/modal-route-host.component";
import { writeAccessGuard } from "../accounts.guards";
import { INSTALLMENT_DISCARD_TEXTS } from "./installment-discard-texts";

const loadHost = () => import("@app/shared/modal/modal-route-host.component").then((m) => m.ModalRouteHostComponent);
const loadForm = () => import("./installment-form-dialog.component").then((m) => m.InstallmentFormDialogComponent);

const data = {
    modal: { load: loadForm, size: "2xl", tall: true, discard: INSTALLMENT_DISCARD_TEXTS } satisfies ModalRouteData,
};

// Con la tarjeta en la ruta, el formulario la trae elegida; sin ella, muestra la lista de tarjetas.
export const installmentModalRoutes: Routes = [
    {
        path: "tarjeta/:id/nueva-compra",
        outlet: "modal",
        loadComponent: loadHost,
        canActivate: [writeAccessGuard],
        canDeactivate: [modalLeaveGuard],
        data,
    },
    {
        path: "compras/nueva",
        outlet: "modal",
        loadComponent: loadHost,
        canActivate: [writeAccessGuard],
        canDeactivate: [modalLeaveGuard],
        data,
    },
];
