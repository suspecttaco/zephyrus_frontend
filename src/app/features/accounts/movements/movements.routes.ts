import type { Routes } from "@angular/router";
import { unsavedMovementChangesGuard } from "./movements.guards";
import { writeAccessGuard } from "../accounts.guards";
import { AllMovementsPageComponent } from "./all-movements-page.component";
import { MovementFormPageComponent } from "./movement-form-page.component";
import { MOVEMENT_TEXTS } from "./movements-texts";

const routes: Routes = [
    {
        path: "",
        pathMatch: "full",
        title: MOVEMENT_TEXTS.routeTitles.all,
        component: AllMovementsPageComponent,
    },
    {
        path: "nuevo",
        title: MOVEMENT_TEXTS.routeTitles.create,
        component: MovementFormPageComponent,
        canActivate: [writeAccessGuard],
        canDeactivate: [unsavedMovementChangesGuard],
    },
    {
        path: ":movementId/editar",
        title: MOVEMENT_TEXTS.routeTitles.edit,
        component: MovementFormPageComponent,
        canActivate: [writeAccessGuard],
        canDeactivate: [unsavedMovementChangesGuard],
    },
];

export default routes;
