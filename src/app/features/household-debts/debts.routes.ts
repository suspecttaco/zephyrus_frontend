import type { Routes } from "@angular/router";
import { matrixParams, redirectToModal } from "@app/shared";
import { DebtDetailPageComponent } from "./debt-detail-page.component";
import { DebtsPageComponent } from "./debts-page.component";
import { DEBT_TEXTS } from "./debts-texts";

const { routeTitles } = DEBT_TEXTS;

// El enlace anterior al formulario traía el gasto y el deudor en la query: ahora viajan en el modal.
const FORM_QUERY = ["gasto", "deudor"] as const;

export const DEBTS_ROUTES: Routes = [
    { path: "", pathMatch: "full", title: routeTitles.list, component: DebtsPageComponent },
    {
        path: "nueva",
        canActivate: [
            redirectToModal(
                (route) => ({
                    primary: "/deudas",
                    modal: `deuda-hogar/nueva${matrixParams({
                        gasto: route.queryParamMap.get("gasto"),
                        deudor: route.queryParamMap.get("deudor"),
                    })}`,
                }),
                FORM_QUERY,
            ),
        ],
        children: [],
    },
    { path: ":id", title: routeTitles.detail, component: DebtDetailPageComponent },
    { path: "**", redirectTo: "" },
];

export default DEBTS_ROUTES;
