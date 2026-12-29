import type { Routes } from "@angular/router";
import { modalLeaveGuard } from "@app/shared/modal/modal-leave.guard";
import type { ModalRouteData } from "@app/shared/modal/modal-route-host.component";
import { GROUP_DISCARD_TEXTS } from "./group-discard-texts";
import { groupCreateGuard } from "./groups.guards";

const loadHost = () => import("@app/shared/modal/modal-route-host.component").then((m) => m.ModalRouteHostComponent);
const loadGroupForm = () => import("./group-form-dialog.component").then((m) => m.GroupFormDialogComponent);
const loadInvite = () => import("./invite-dialog.component").then((m) => m.InviteDialogComponent);

const groupData = { modal: { load: loadGroupForm, size: "xl", discard: GROUP_DISCARD_TEXTS } satisfies ModalRouteData };
const inviteData = { modal: { load: loadInvite, size: "lg", discard: GROUP_DISCARD_TEXTS } satisfies ModalRouteData };

// Las rutas son relativas al prefijo «grupo» de la salida «modal»; el grupo viaja como parámetro de la ruta.
const routes: Routes = [
    {
        path: "nuevo",
        loadComponent: loadHost,
        canActivate: [groupCreateGuard],
        canDeactivate: [modalLeaveGuard],
        data: groupData,
    },
    { path: ":id/editar", loadComponent: loadHost, canDeactivate: [modalLeaveGuard], data: groupData },
    { path: ":id/invitar", loadComponent: loadHost, canDeactivate: [modalLeaveGuard], data: inviteData },
    { path: ":id/miembros/nuevo", redirectTo: ":id/invitar" },
];

export default routes;
