import type { Routes } from "@angular/router";
import { matrixParams, redirectToModal } from "@app/shared";
import { SettlementDetailPageComponent } from "./settlement-detail-page.component";
import { SettlementsPageComponent } from "./settlements-page.component";
import { SETTLEMENT_TEXTS } from "./settlements-texts";

const { routeTitles } = SETTLEMENT_TEXTS;

// El enlace anterior al formulario traía el par, el monto y el modo en la query: ahora viajan en el modal.
const FORM_QUERY = ["de", "a", "monto", "modo"] as const;

export const SETTLEMENTS_ROUTES: Routes = [
    { path: "", pathMatch: "full", title: routeTitles.list, component: SettlementsPageComponent },
    {
        path: "nueva",
        canActivate: [
            redirectToModal(
                (route) => ({
                    primary: "/liquidaciones",
                    modal: `liquidacion/nueva${matrixParams({
                        de: route.queryParamMap.get("de"),
                        a: route.queryParamMap.get("a"),
                        monto: route.queryParamMap.get("monto"),
                        modo: route.queryParamMap.get("modo"),
                    })}`,
                }),
                FORM_QUERY,
            ),
        ],
        children: [],
    },
    { path: ":id", title: routeTitles.detail, component: SettlementDetailPageComponent },
    { path: "**", redirectTo: "" },
];

export default SETTLEMENTS_ROUTES;
