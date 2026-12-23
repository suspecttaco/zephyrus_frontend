import type { Routes } from "@angular/router";
import { matrixParams, redirectToModal } from "@app/shared";
import { BudgetsPageComponent } from "./budgets-page.component";
import { BudgetsState } from "./budgets-state.service";
import { REPORTS_TEXTS } from "./reports-texts";

export const BUDGETS_ROUTES: Routes = [
    {
        path: "",
        pathMatch: "full",
        title: REPORTS_TEXTS.routeTitles.budgets,
        component: BudgetsPageComponent,
        providers: [BudgetsState],
    },
    {
        path: "nuevo",
        canActivate: [
            redirectToModal(
                (route) => ({
                    primary: "/presupuestos",
                    modal: `presupuesto/nuevo${matrixParams({ categoria: route.queryParamMap.get("categoria") })}`,
                }),
                ["categoria"],
            ),
        ],
        children: [],
    },
    { path: "**", redirectTo: "" },
];

export default BUDGETS_ROUTES;
