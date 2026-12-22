import type { Routes } from "@angular/router";
import { modalLeaveGuard } from "@app/shared/modal/modal-leave.guard";
import type { ModalRouteData } from "@app/shared/modal/modal-route-host.component";
import { writeAccessGuard } from "../accounts.guards";
import { MOVEMENT_DISCARD_TEXTS } from "./movement-discard-texts";

const loadHost = () => import("@app/shared/modal/modal-route-host.component").then((m) => m.ModalRouteHostComponent);
const loadForm = () => import("./movement-form-dialog.component").then((m) => m.MovementFormDialogComponent);

const data = {
    modal: { load: loadForm, size: "2xl", discard: MOVEMENT_DISCARD_TEXTS } satisfies ModalRouteData,
};

// El contexto (cuenta, tipo) viaja en parámetros de matriz del segmento: la query de la URL es la del origen.
export const movementModalRoutes: Routes = [
    {
        path: "movimiento/nuevo",
        outlet: "modal",
        loadComponent: loadHost,
        canActivate: [writeAccessGuard],
        canDeactivate: [modalLeaveGuard],
        data,
    },
    {
        path: "movimiento/:id/editar",
        outlet: "modal",
        loadComponent: loadHost,
        canActivate: [writeAccessGuard],
        canDeactivate: [modalLeaveGuard],
        data,
    },
];
