import type { Routes } from "@angular/router";
import { modalLeaveGuard } from "@app/shared/modal/modal-leave.guard";
import type { ModalRouteData } from "@app/shared/modal/modal-route-host.component";
import { EXPENSE_DISCARD_TEXTS } from "./expense-discard-texts";
import { expenseCreateGuard, expenseEditGuard } from "./expenses.guards";

const loadHost = () => import("@app/shared/modal/modal-route-host.component").then((m) => m.ModalRouteHostComponent);
const loadForm = () => import("./expense-form-dialog.component").then((m) => m.ExpenseFormDialogComponent);

const data = { modal: { load: loadForm, size: "2xl", discard: EXPENSE_DISCARD_TEXTS } satisfies ModalRouteData };

const routes: Routes = [
    {
        path: "nuevo",
        loadComponent: loadHost,
        canActivate: [expenseCreateGuard],
        canDeactivate: [modalLeaveGuard],
        data,
    },
    {
        path: ":id/editar",
        loadComponent: loadHost,
        canActivate: [expenseEditGuard],
        canDeactivate: [modalLeaveGuard],
        data,
    },
];

export default routes;
