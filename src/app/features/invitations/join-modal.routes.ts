import type { Routes } from "@angular/router";
import type { ModalRouteData } from "@app/shared/modal/modal-route-host.component";

const loadHost = () => import("@app/shared/modal/modal-route-host.component").then((m) => m.ModalRouteHostComponent);
const loadDialog = () => import("./join-dialog.component").then((m) => m.JoinDialogComponent);

const data = { modal: { load: loadDialog, size: "md" } satisfies ModalRouteData };

const routes: Routes = [{ path: "", loadComponent: loadHost, data }];

export default routes;
