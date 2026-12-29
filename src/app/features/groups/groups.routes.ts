import type { ActivatedRouteSnapshot, Routes } from "@angular/router";
import { redirectToModal } from "@app/shared";
import { GroupDetailPageComponent } from "./group-detail-page.component";
import { GroupsListPageComponent } from "./groups-list-page.component";
import { GROUP_TEXTS } from "./groups-texts";

const { routeTitles } = GROUP_TEXTS;

const idOf = (route: ActivatedRouteSnapshot): string => encodeURIComponent(route.paramMap.get("id") ?? "");

// Los enlaces anteriores a los formularios abren el modal sobre el grupo o sobre la lista.
const routes: Routes = [
    { path: "", pathMatch: "full", title: routeTitles.list, component: GroupsListPageComponent },
    {
        path: "nuevo",
        canActivate: [redirectToModal(() => ({ primary: "/grupo", modal: "grupo/nuevo" }))],
        children: [],
    },
    { path: ":id", title: routeTitles.detail, component: GroupDetailPageComponent },
    {
        path: ":id/editar",
        canActivate: [
            redirectToModal((route) => ({ primary: `/grupo/${idOf(route)}`, modal: `grupo/${idOf(route)}/editar` })),
        ],
        children: [],
    },
    ...[":id/invitar", ":id/miembros/nuevo"].map((path) => ({
        path,
        canActivate: [
            redirectToModal((route) => ({
                primary: `/grupo/${idOf(route)}`,
                modal: `grupo/${idOf(route)}/invitar`,
            })),
        ],
        children: [],
    })),
];

export default routes;
