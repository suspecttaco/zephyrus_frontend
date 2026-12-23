import type { ActivatedRouteSnapshot, Routes } from "@angular/router";
import { redirectToModal } from "@app/shared";
import { ExpenseDetailPageComponent } from "./expense-detail-page.component";
import { ExpensesListPageComponent } from "./expenses-list-page.component";
import { EXPENSE_TEXTS } from "./expenses-texts";

const { routeTitles } = EXPENSE_TEXTS;

const idOf = (route: ActivatedRouteSnapshot): string => encodeURIComponent(route.paramMap.get("id") ?? "");

// Los enlaces anteriores a los formularios abren el modal sobre la lista o sobre el detalle del gasto.
const routes: Routes = [
    { path: "", pathMatch: "full", title: routeTitles.list, component: ExpensesListPageComponent },
    {
        path: "nuevo",
        canActivate: [redirectToModal(() => ({ primary: "/gastos-grupo", modal: "gasto-grupo/nuevo" }))],
        children: [],
    },
    {
        path: ":id/editar",
        canActivate: [
            redirectToModal((route) => ({
                primary: `/gastos-grupo/${idOf(route)}`,
                modal: `gasto-grupo/${idOf(route)}/editar`,
            })),
        ],
        children: [],
    },
    { path: ":id", title: routeTitles.detail, component: ExpenseDetailPageComponent },
];

export default routes;
