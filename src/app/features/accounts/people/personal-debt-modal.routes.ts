import type { Routes } from "@angular/router";
import { modalLeaveGuard } from "@app/shared/modal/modal-leave.guard";
import type { ModalRouteData } from "@app/shared/modal/modal-route-host.component";
import { PERSONAL_DEBT_DISCARD_TEXTS } from "./personal-debt-discard-texts";
import { peopleWriteGuard } from "./people.guards";

const loadHost = () => import("@app/shared/modal/modal-route-host.component").then((m) => m.ModalRouteHostComponent);
const loadForm = () => import("./personal-debt-form-dialog.component").then((m) => m.PersonalDebtFormDialogComponent);

const data = {
    readOnly: "debt",
    modal: { load: loadForm, size: "2xl", discard: PERSONAL_DEBT_DISCARD_TEXTS } satisfies ModalRouteData,
};

// El contacto, el origen y el movimiento o la compra sugeridos viajan como parámetros de matriz del segmento.
const routes: Routes = [
    { path: "nueva", loadComponent: loadHost, canActivate: [peopleWriteGuard], canDeactivate: [modalLeaveGuard], data },
];

export default routes;
