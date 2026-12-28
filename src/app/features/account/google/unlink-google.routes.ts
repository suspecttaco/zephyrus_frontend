import type { Routes } from "@angular/router";
import { modalLeaveGuard } from "@app/shared/modal/modal-leave.guard";
import type { ModalRouteData } from "@app/shared/modal/modal-route-host.component";

const loadHost = () => import("@app/shared/modal/modal-route-host.component").then((m) => m.ModalRouteHostComponent);
const loadDialog = () => import("./unlink-google-dialog.component").then((m) => m.UnlinkGoogleDialogComponent);

const data = { modal: { load: loadDialog, size: "lg" } satisfies ModalRouteData };

const routes: Routes = [{ path: "", loadComponent: loadHost, canDeactivate: [modalLeaveGuard], data }];

export default routes;
