import type { ActivatedRouteSnapshot, Routes } from "@angular/router";
import { redirectToModal } from "@app/shared";
import { writeAccessGuard } from "../accounts.guards";
import { RecurringDetailPageComponent } from "./recurring-detail-page.component";
import { RecurringListPageComponent } from "./recurring-list-page.component";
import { confirmReturn, parseConfirmParams } from "./recurring-params";
import { RECURRING_TEXTS } from "./recurring-texts";

const { routeTitles } = RECURRING_TEXTS;

// `origen` y `ocurrencia` solo servían para elegir el fondo y la ocurrencia: ahora el fondo es el origen y la ocurrencia va en el modal.
const LEGACY_QUERY = ["origen", "ocurrencia"] as const;

const idOf = (route: ActivatedRouteSnapshot): string => route.paramMap.get("id") ?? "";

function confirmTarget(route: ActivatedRouteSnapshot) {
    const { occurrence, origin } = parseConfirmParams(route.queryParamMap);
    return confirmReturn(origin, idOf(route), occurrence);
}

const routes: Routes = [
    { path: "", pathMatch: "full", title: routeTitles.list, component: RecurringListPageComponent },
    {
        path: "nuevo",
        canActivate: [
            writeAccessGuard,
            redirectToModal(() => ({ primary: "/pagos-recurrentes", modal: "pago-recurrente/nuevo" }), LEGACY_QUERY),
        ],
        children: [],
    },
    { path: ":id", title: routeTitles.detail, component: RecurringDetailPageComponent },
    {
        path: ":id/editar",
        canActivate: [
            writeAccessGuard,
            redirectToModal(
                (route) => ({
                    primary: `/pagos-recurrentes/${encodeURIComponent(idOf(route))}`,
                    modal: `pago-recurrente/${encodeURIComponent(idOf(route))}/editar`,
                }),
                LEGACY_QUERY,
            ),
        ],
        children: [],
    },
    {
        path: ":id/confirmar",
        canActivate: [
            writeAccessGuard,
            redirectToModal(
                (route) => {
                    const { occurrence } = parseConfirmParams(route.queryParamMap);
                    return {
                        primary: confirmTarget(route).path.join("/"),
                        modal: `pago-recurrente/${encodeURIComponent(idOf(route))}/confirmar${
                            occurrence === "" ? "" : `;ocurrencia=${occurrence}`
                        }`,
                    };
                },
                LEGACY_QUERY,
                (route) => confirmTarget(route).queryParams,
            ),
        ],
        children: [],
    },
];

export default routes;
