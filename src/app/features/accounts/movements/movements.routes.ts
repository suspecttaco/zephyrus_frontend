import type { ActivatedRouteSnapshot, Routes } from "@angular/router";
import { redirectToModal } from "@app/shared";
import { writeAccessGuard } from "../accounts.guards";
import { AllMovementsPageComponent } from "./all-movements-page.component";
import { MOVEMENT_TEXTS } from "./movements-texts";
import { returnTarget } from "./return-target";

const LEGACY_QUERY = ["origen", "volver", "cuenta", "tipo"] as const;

function matrix(params: Record<string, string | undefined>): string {
    return Object.entries(params)
        .filter((entry): entry is [string, string] => entry[1] !== undefined)
        .map(([key, value]) => `;${key}=${encodeURIComponent(value)}`)
        .join("");
}

// Los enlaces anteriores traían el origen y el contexto en la query: ahora el origen es el fondo y el contexto va en el modal.
function legacyBackground(route: ActivatedRouteSnapshot): string {
    const origin = returnTarget(route.queryParamMap);
    if (origin !== null) {
        return origin.path[0] ?? "/movimientos";
    }
    const account = route.queryParamMap.get("cuenta");
    return account === null ? "/movimientos" : `/cuentas/${encodeURIComponent(account)}`;
}

const filtersOf = (route: ActivatedRouteSnapshot): Record<string, string> =>
    returnTarget(route.queryParamMap)?.queryParams ?? {};

const routes: Routes = [
    {
        path: "",
        pathMatch: "full",
        title: MOVEMENT_TEXTS.routeTitles.all,
        component: AllMovementsPageComponent,
    },
    {
        path: "nuevo",
        canActivate: [
            writeAccessGuard,
            redirectToModal(
                (route) => ({
                    primary: legacyBackground(route),
                    modal: `movimiento/nuevo${matrix({
                        cuenta: route.queryParamMap.get("cuenta") ?? undefined,
                        tipo: route.queryParamMap.get("tipo") ?? undefined,
                    })}`,
                }),
                LEGACY_QUERY,
                filtersOf,
            ),
        ],
        children: [],
    },
    {
        path: ":movementId/editar",
        canActivate: [
            writeAccessGuard,
            redirectToModal(
                (route) => ({
                    primary: legacyBackground(route),
                    modal: `movimiento/${encodeURIComponent(route.paramMap.get("movementId") ?? "")}/editar${matrix({
                        cuenta: route.queryParamMap.get("cuenta") ?? undefined,
                    })}`,
                }),
                LEGACY_QUERY,
                filtersOf,
            ),
        ],
        children: [],
    },
];

export default routes;
