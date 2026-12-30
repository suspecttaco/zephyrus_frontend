import type { ActivatedRouteSnapshot, Routes } from "@angular/router";
import { redirectToModal } from "@app/shared";
import { HouseholdDashboardPageComponent } from "./dashboard/household-dashboard-page.component";
import { GroupDetailPageComponent } from "./group-detail-page.component";
import { GroupsListPageComponent } from "./groups-list-page.component";
import { GROUP_TEXTS } from "./groups-texts";

const { routeTitles } = GROUP_TEXTS;

const idOf = (route: ActivatedRouteSnapshot): string => encodeURIComponent(route.paramMap.get("id") ?? "");
const settingsOf = (route: ActivatedRouteSnapshot): string => `/grupo/${idOf(route)}/ajustes`;

// Los enlaces anteriores a los formularios abren el modal sobre los ajustes del grupo o sobre la lista.
const routes: Routes = [
    { path: "", pathMatch: "full", title: routeTitles.list, component: GroupsListPageComponent },
    {
        path: "nuevo",
        canActivate: [redirectToModal(() => ({ primary: "/grupo", modal: "grupo/nuevo" }))],
        children: [],
    },
    { path: ":id", title: routeTitles.dashboard, component: HouseholdDashboardPageComponent },
    { path: ":id/ajustes", title: routeTitles.detail, component: GroupDetailPageComponent },
    {
        path: ":id/editar",
        canActivate: [
            redirectToModal((route) => ({ primary: settingsOf(route), modal: `grupo/${idOf(route)}/editar` })),
        ],
        children: [],
    },
    ...[":id/invitar", ":id/miembros/nuevo"].map((path) => ({
        path,
        canActivate: [
            redirectToModal((route) => ({
                primary: settingsOf(route),
                modal: `grupo/${idOf(route)}/invitar`,
            })),
        ],
        children: [],
    })),
];

export default routes;
