import type { Routes } from "@angular/router";
import { modalLeaveGuard } from "@app/shared/modal/modal-leave.guard";
import type { ModalRouteData } from "@app/shared/modal/modal-route-host.component";
import { writeAccessGuard } from "./accounts.guards";
import { ACCOUNT_DISCARD_TEXTS } from "./account-discard-texts";

const loadHost = () => import("@app/shared/modal/modal-route-host.component").then((m) => m.ModalRouteHostComponent);
const loadForm = () => import("./account-form-dialog.component").then((m) => m.AccountFormDialogComponent);

// Rutas auxiliares del outlet «modal» del shell: la ruta primaria no cambia, así que el origen sigue montado debajo.
export const accountModalRoutes: Routes = [
    {
        path: "cuenta/nueva",
        outlet: "modal",
        loadComponent: loadHost,
        canActivate: [writeAccessGuard],
        canDeactivate: [modalLeaveGuard],
        data: { modal: { load: loadForm, size: "xl", discard: ACCOUNT_DISCARD_TEXTS } satisfies ModalRouteData },
    },
    {
        path: "cuenta/:id/editar",
        outlet: "modal",
        loadComponent: loadHost,
        canActivate: [writeAccessGuard],
        canDeactivate: [modalLeaveGuard],
        data: { modal: { load: loadForm, size: "xl", discard: ACCOUNT_DISCARD_TEXTS } satisfies ModalRouteData },
    },
];
