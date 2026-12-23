import type { Routes } from "@angular/router";
import { matrixParams, redirectToModal } from "@app/shared";

export const NOTIFICATIONS_ROUTES: Routes = [
    {
        path: "",
        pathMatch: "full",
        canActivate: [
            redirectToModal(
                (route) => ({
                    primary: "/",
                    modal: `notificaciones${matrixParams({
                        estado: route.queryParamMap.get("estado"),
                        pagina: route.queryParamMap.get("pagina"),
                    })}`,
                }),
                ["estado", "pagina"],
            ),
        ],
        children: [],
    },
    { path: "**", redirectTo: "" },
];

export default NOTIFICATIONS_ROUTES;
