import type { ActivatedRouteSnapshot, Routes } from "@angular/router";
import { matrixParams, redirectToModal } from "@app/shared";
import { DebtDetailPageComponent } from "./debt-detail-page.component";
import { DebtsListPageComponent } from "./debts-list-page.component";
import { DebtsListState } from "./debts-list-state.service";
import { PeopleFrameComponent } from "./people-frame.component";
import { PeopleListPageComponent } from "./people-list-page.component";
import { PeopleListState } from "./people-list-state.service";
import { PeopleOverview } from "./people-overview.service";
import { PEOPLE_TEXTS } from "./people-texts";
import { PersonDetailPageComponent } from "./person-detail-page.component";

const { routeTitles } = PEOPLE_TEXTS;

const idOf = (route: ActivatedRouteSnapshot): string => encodeURIComponent(route.paramMap.get("id") ?? "");

// Los enlaces anteriores a los formularios traían el contexto en la query: ahora viaja en el modal.
const DEBT_QUERY = ["persona", "origen", "movimiento", "cuenta", "compra"] as const;

export const PEOPLE_ROUTES: Routes = [
    {
        path: "",
        component: PeopleFrameComponent,
        providers: [PeopleOverview],
        children: [
            {
                path: "",
                pathMatch: "full",
                title: routeTitles.list,
                component: PeopleListPageComponent,
                providers: [PeopleListState],
            },
            {
                path: "deudas",
                pathMatch: "full",
                title: routeTitles.debts,
                component: DebtsListPageComponent,
                providers: [DebtsListState],
            },
        ],
    },
    {
        path: "nueva",
        canActivate: [
            redirectToModal(
                (route) => ({
                    primary: "/contactos",
                    modal: `contacto/nuevo${matrixParams({ volver: route.queryParamMap.get("volver") })}`,
                }),
                ["volver"],
            ),
        ],
        children: [],
    },
    {
        path: "deudas/nueva",
        canActivate: [
            redirectToModal(
                (route) => ({
                    primary: "/contactos/deudas",
                    modal: `deuda-personal/nueva${matrixParams({
                        persona: route.queryParamMap.get("persona"),
                        origen: route.queryParamMap.get("origen"),
                        movimiento: route.queryParamMap.get("movimiento"),
                        cuenta: route.queryParamMap.get("cuenta"),
                        compra: route.queryParamMap.get("compra"),
                    })}`,
                }),
                DEBT_QUERY,
            ),
        ],
        children: [],
    },
    { path: "deudas/:id", title: routeTitles.debtDetail, component: DebtDetailPageComponent },
    {
        path: ":id/editar",
        canActivate: [
            redirectToModal((route) => ({
                primary: `/contactos/${idOf(route)}`,
                modal: `contacto/${idOf(route)}/editar`,
            })),
        ],
        children: [],
    },
    { path: ":id", title: routeTitles.person, component: PersonDetailPageComponent },
    { path: "**", redirectTo: "" },
];

export default PEOPLE_ROUTES;
