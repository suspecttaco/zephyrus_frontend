import type { Routes } from "@angular/router";
import { modalLeaveGuard } from "@app/shared/modal/modal-leave.guard";
import type { ModalRouteData } from "@app/shared/modal/modal-route-host.component";
import { LI_TEXTS } from "./loans-investments-texts";

const loadHost = () => import("@app/shared/modal/modal-route-host.component").then((m) => m.ModalRouteHostComponent);
const loadForm = () => import("./loan-form-dialog.component").then((m) => m.LoanFormDialogComponent);

const data = { modal: { load: loadForm, size: "xl", discard: LI_TEXTS.loanForm } satisfies ModalRouteData };

// Sin guarda de escritura: quien solo lee ve el aviso dentro del modal, sobre la vista de origen.
const routes: Routes = [{ path: "nuevo", loadComponent: loadHost, canDeactivate: [modalLeaveGuard], data }];

export default routes;
