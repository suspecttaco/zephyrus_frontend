import type { Routes } from "@angular/router";
import { AccessPageComponent } from "./access-page.component";

const routes: Routes = [
    { path: "", component: AccessPageComponent },
    {
        path: "cuenta-eliminada",
        title: "Cuenta eliminada · Zaldeo",
        loadComponent: () =>
            import("@app/features/account/delete-account/account-deleted-page.component").then(
                (m) => m.AccountDeletedPageComponent,
            ),
    },
];

export default routes;
