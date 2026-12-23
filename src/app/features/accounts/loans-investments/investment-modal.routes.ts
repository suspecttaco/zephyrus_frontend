import type { Routes } from "@angular/router";
import { modalLeaveGuard } from "@app/shared/modal/modal-leave.guard";
import type { ModalRouteData } from "@app/shared/modal/modal-route-host.component";
import { LI_TEXTS } from "./loans-investments-texts";

const loadHost = () => import("@app/shared/modal/modal-route-host.component").then((m) => m.ModalRouteHostComponent);
const loadForm = () => import("./investment-form-dialog.component").then((m) => m.InvestmentFormDialogComponent);

const data = { modal: { load: loadForm, size: "xl", discard: LI_TEXTS.investmentForm } satisfies ModalRouteData };

// Sin guarda de permisos: quien no administra ve el aviso dentro del modal, sobre la vista de origen.
const routes: Routes = [{ path: "nueva", loadComponent: loadHost, canDeactivate: [modalLeaveGuard], data }];

export default routes;
