import type { Routes } from "@angular/router";
import { unsavedMovementChangesGuard } from "./movements.guards";
import { writeAccessGuard } from "../accounts.guards";
import { MovementFormPageComponent } from "./movement-form-page.component";
import { MOVEMENT_TEXTS } from "./movements-texts";

const routes: Routes = [
    {
        path: "nuevo",
        title: MOVEMENT_TEXTS.routeTitles.create,
        component: MovementFormPageComponent,
        canActivate: [writeAccessGuard],
        canDeactivate: [unsavedMovementChangesGuard],
    },
];

export default routes;
