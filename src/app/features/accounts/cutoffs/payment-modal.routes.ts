import type { Routes } from "@angular/router";
import { modalLeaveGuard } from "@app/shared/modal/modal-leave.guard";
import type { ModalRouteData } from "@app/shared/modal/modal-route-host.component";
import { writeAccessGuard } from "../accounts.guards";
import { PAYMENT_DISCARD_TEXTS } from "./payment-discard-texts";

const loadHost = () => import("@app/shared/modal/modal-route-host.component").then((m) => m.ModalRouteHostComponent);
const loadForm = () => import("./payment-form-dialog.component").then((m) => m.PaymentFormDialogComponent);

const data = {
    modal: { load: loadForm, size: "2xl", discard: PAYMENT_DISCARD_TEXTS } satisfies ModalRouteData,
};

export const paymentModalRoutes: Routes = [
    {
        path: "tarjeta/:id/pagar",
        outlet: "modal",
        loadComponent: loadHost,
        canActivate: [writeAccessGuard],
        canDeactivate: [modalLeaveGuard],
        data,
    },
];
