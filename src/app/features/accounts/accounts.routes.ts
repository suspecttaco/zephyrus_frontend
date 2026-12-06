import type { Routes } from "@angular/router";
import { AccountDetailPageComponent } from "./account-detail-page.component";
import { AccountFormPageComponent } from "./account-form-page.component";
import { AccountsPageComponent } from "./accounts-page.component";
import { unsavedAccountChangesGuard, writeAccessGuard } from "./accounts.guards";
import { ACCOUNT_TEXTS } from "./accounts-texts";

const { routeTitles } = ACCOUNT_TEXTS;

const routes: Routes = [
    { path: "", title: routeTitles.list, component: AccountsPageComponent },
    {
        path: "nueva",
        title: routeTitles.create,
        component: AccountFormPageComponent,
        canActivate: [writeAccessGuard],
        canDeactivate: [unsavedAccountChangesGuard],
    },
    { path: ":id", title: routeTitles.detail, component: AccountDetailPageComponent },
    {
        path: ":id/editar",
        title: routeTitles.edit,
        component: AccountFormPageComponent,
        canActivate: [writeAccessGuard],
        canDeactivate: [unsavedAccountChangesGuard],
    },
];

export default routes;
