import { inject } from "@angular/core";
import { Router, type Routes } from "@angular/router";
import { redirectToModal } from "@app/shared";
import { writeAccessGuard } from "../accounts.guards";
import { CutoffsPageComponent } from "./cutoffs-page.component";
import { CUTOFF_TEXTS } from "./cutoffs-texts";

const { routeTitles } = CUTOFF_TEXTS;

// «:id/pagar» es el enlace anterior al modal: lo abre sobre Inicio con `origen=inicio` y, si no, sobre el detalle de la tarjeta.
const routes: Routes = [
    { path: "", pathMatch: "full", title: routeTitles.list, component: CutoffsPageComponent },
    {
        path: ":id/pagar",
        canActivate: [
            writeAccessGuard,
            redirectToModal(
                (route) => {
                    const id = route.paramMap.get("id") ?? "";
                    return {
                        primary: route.queryParamMap.get("origen") === "inicio" ? "/" : `/cuentas/${id}`,
                        modal: `tarjeta/${id}/pagar`,
                    };
                },
                ["origen"],
            ),
        ],
        children: [],
    },
    // El ciclo de la tarjeta vive en el detalle de la cuenta; la redirección conserva `corte`, `vista` y `pagina`.
    {
        path: ":id",
        pathMatch: "full",
        redirectTo: ({ params, queryParams }) =>
            inject(Router).createUrlTree(["/cuentas", params["id"]], { queryParams }),
    },
];

export default routes;
