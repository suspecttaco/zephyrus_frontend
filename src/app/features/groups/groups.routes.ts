import type { Routes } from "@angular/router";
import { GroupDetailPageComponent } from "./group-detail-page.component";
import { GroupFormPageComponent } from "./group-form-page.component";
import { groupCreateGuard, unsavedGroupChangesGuard } from "./groups.guards";
import { GroupsListPageComponent } from "./groups-list-page.component";
import { GROUP_TEXTS } from "./groups-texts";
import { MemberFormPageComponent } from "./member-form-page.component";

const { routeTitles } = GROUP_TEXTS;

const routes: Routes = [
    { path: "", pathMatch: "full", title: routeTitles.list, component: GroupsListPageComponent },
    {
        path: "nuevo",
        title: routeTitles.create,
        component: GroupFormPageComponent,
        data: { mode: "create" },
        canActivate: [groupCreateGuard],
        canDeactivate: [unsavedGroupChangesGuard],
    },
    { path: ":id", title: routeTitles.detail, component: GroupDetailPageComponent },
    {
        path: ":id/editar",
        title: routeTitles.edit,
        component: GroupFormPageComponent,
        data: { mode: "edit" },
        canDeactivate: [unsavedGroupChangesGuard],
    },
    {
        path: ":id/miembros/nuevo",
        title: routeTitles.addMember,
        component: MemberFormPageComponent,
        canDeactivate: [unsavedGroupChangesGuard],
    },
];

export default routes;
