import type { Routes } from "@angular/router";
import { ProfilePageComponent } from "./profile-page.component";
import { unsavedChangesGuard } from "./unsaved-changes.guard";

const routes: Routes = [
    { path: "", component: ProfilePageComponent, canDeactivate: [unsavedChangesGuard] },
    {
        path: "eliminar-cuenta",
        title: "Eliminar cuenta · Zephyrus",
        loadComponent: () =>
            import("@app/features/account/delete-account/delete-account-page.component").then(
                (m) => m.DeleteAccountPageComponent,
            ),
    },
];

export default routes;
