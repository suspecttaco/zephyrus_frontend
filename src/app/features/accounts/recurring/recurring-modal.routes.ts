import type { Routes } from "@angular/router";
import { modalLeaveGuard } from "@app/shared/modal/modal-leave.guard";
import type { ModalRouteData } from "@app/shared/modal/modal-route-host.component";
import { writeAccessGuard } from "../accounts.guards";
import { RECURRING_DISCARD_TEXTS } from "./recurring-discard-texts";

const loadHost = () => import("@app/shared/modal/modal-route-host.component").then((m) => m.ModalRouteHostComponent);
const loadForm = () => import("./recurring-form-dialog.component").then((m) => m.RecurringFormDialogComponent);
const loadConfirm = () => import("./recurring-confirm-dialog.component").then((m) => m.RecurringConfirmDialogComponent);

const formData = {
    modal: { load: loadForm, size: "2xl", discard: RECURRING_DISCARD_TEXTS } satisfies ModalRouteData,
};
const confirmData = {
    modal: { load: loadConfirm, size: "2xl", discard: RECURRING_DISCARD_TEXTS } satisfies ModalRouteData,
};

// La ocurrencia que se confirma viaja en un parámetro de matriz del segmento: la query de la URL es la del origen.
export const recurringModalRoutes: Routes = [
    {
        path: "pago-recurrente/nuevo",
        outlet: "modal",
        loadComponent: loadHost,
        canActivate: [writeAccessGuard],
        canDeactivate: [modalLeaveGuard],
        data: formData,
    },
    {
        path: "pago-recurrente/:id/editar",
        outlet: "modal",
        loadComponent: loadHost,
        canActivate: [writeAccessGuard],
        canDeactivate: [modalLeaveGuard],
        data: formData,
    },
    {
        path: "pago-recurrente/:id/confirmar",
        outlet: "modal",
        loadComponent: loadHost,
        canActivate: [writeAccessGuard],
        canDeactivate: [modalLeaveGuard],
        data: confirmData,
    },
];
