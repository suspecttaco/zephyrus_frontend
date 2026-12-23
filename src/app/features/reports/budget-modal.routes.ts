import type { Routes } from "@angular/router";
import { modalLeaveGuard } from "@app/shared/modal/modal-leave.guard";
import type { ModalRouteData } from "@app/shared/modal/modal-route-host.component";
import { REPORTS_TEXTS } from "./reports-texts";

const loadHost = () => import("@app/shared/modal/modal-route-host.component").then((m) => m.ModalRouteHostComponent);
const loadForm = () => import("./budget-form-dialog.component").then((m) => m.BudgetFormDialogComponent);

const data = { modal: { load: loadForm, size: "xl", discard: REPORTS_TEXTS.form } satisfies ModalRouteData };

// Sin guarda de escritura: quien no administra ve el aviso dentro del modal, sobre la vista de origen.
const routes: Routes = [{ path: "nuevo", loadComponent: loadHost, canDeactivate: [modalLeaveGuard], data }];

export default routes;
