import type { Routes } from "@angular/router";
import { modalLeaveGuard } from "@app/shared/modal/modal-leave.guard";
import type { ModalRouteData } from "@app/shared/modal/modal-route-host.component";
import { CHANGE_PASSWORD_DISCARD } from "@app/shared/account/account-texts";

const loadHost = () => import("@app/shared/modal/modal-route-host.component").then((m) => m.ModalRouteHostComponent);
const loadDialog = () => import("./change-password-dialog.component").then((m) => m.ChangePasswordDialogComponent);

const data = { modal: { load: loadDialog, size: "lg", discard: CHANGE_PASSWORD_DISCARD } satisfies ModalRouteData };

const routes: Routes = [{ path: "", loadComponent: loadHost, canDeactivate: [modalLeaveGuard], data }];

export default routes;
