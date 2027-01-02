import type { Routes } from "@angular/router";
import { modalLeaveGuard } from "@app/shared/modal/modal-leave.guard";
import type { ModalRouteData } from "@app/shared/modal/modal-route-host.component";
import { ADMIN_TEXTS } from "../admin-texts";
import { adminGuard } from "../admin.guards";

const loadHost = () => import("@app/shared/modal/modal-route-host.component").then((m) => m.ModalRouteHostComponent);
const loadDialog = () => import("./news-editor-dialog.component").then((m) => m.NewsEditorDialogComponent);

const data = {
    modal: { load: loadDialog, size: "lg", discard: ADMIN_TEXTS.newsEditor.discard } satisfies ModalRouteData,
};

const routes: Routes = [
    { path: "", loadComponent: loadHost, canActivate: [adminGuard], canDeactivate: [modalLeaveGuard], data },
];

export default routes;
