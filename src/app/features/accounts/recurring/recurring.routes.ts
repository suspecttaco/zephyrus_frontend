import type { Routes } from "@angular/router";
import { ConfirmFormPageComponent } from "./confirm-form-page.component";
import { RecurringDetailPageComponent } from "./recurring-detail-page.component";
import { RecurringFormPageComponent } from "./recurring-form-page.component";
import { RecurringListPageComponent } from "./recurring-list-page.component";
import { recurringWriteGuard, unsavedRecurringChangesGuard } from "./recurring.guards";
import { RECURRING_TEXTS } from "./recurring-texts";

const { routeTitles } = RECURRING_TEXTS;

const routes: Routes = [
    { path: "", pathMatch: "full", title: routeTitles.list, component: RecurringListPageComponent },
    {
        path: "nuevo",
        title: routeTitles.create,
        component: RecurringFormPageComponent,
        data: { mode: "create" },
        canActivate: [recurringWriteGuard],
        canDeactivate: [unsavedRecurringChangesGuard],
    },
    { path: ":id", title: routeTitles.detail, component: RecurringDetailPageComponent },
    {
        path: ":id/editar",
        title: routeTitles.edit,
        component: RecurringFormPageComponent,
        data: { mode: "edit" },
        canActivate: [recurringWriteGuard],
        canDeactivate: [unsavedRecurringChangesGuard],
    },
    {
        path: ":id/confirmar",
        title: routeTitles.confirm,
        component: ConfirmFormPageComponent,
        canActivate: [recurringWriteGuard],
        canDeactivate: [unsavedRecurringChangesGuard],
    },
];

export default routes;
