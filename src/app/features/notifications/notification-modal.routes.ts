import type { Routes } from "@angular/router";
import { modalLeaveGuard } from "@app/shared/modal/modal-leave.guard";
import type { ModalRouteData } from "@app/shared/modal/modal-route-host.component";

const loadHost = () => import("@app/shared/modal/modal-route-host.component").then((m) => m.ModalRouteHostComponent);
const loadDialog = () => import("./notifications-dialog.component").then((m) => m.NotificationsDialogComponent);

export const notificationModalRoutes: Routes = [
    {
        path: "notificaciones",
        outlet: "modal",
        loadComponent: loadHost,
        canDeactivate: [modalLeaveGuard],
        data: { modal: { load: loadDialog, size: "3xl" } satisfies ModalRouteData },
    },
];
