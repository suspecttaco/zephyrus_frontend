import type { Routes } from "@angular/router";
import { modalLeaveGuard } from "@app/shared/modal/modal-leave.guard";
import type { ModalRouteData } from "@app/shared/modal/modal-route-host.component";
import { FEEDBACK_DISCARD } from "./feedback-texts";

const loadHost = () => import("@app/shared/modal/modal-route-host.component").then((m) => m.ModalRouteHostComponent);
const loadDialog = () => import("./feedback-dialog.component").then((m) => m.FeedbackDialogComponent);

const data = { modal: { load: loadDialog, size: "lg", discard: FEEDBACK_DISCARD } satisfies ModalRouteData };

const routes: Routes = [{ path: "", loadComponent: loadHost, canDeactivate: [modalLeaveGuard], data }];

export default routes;
