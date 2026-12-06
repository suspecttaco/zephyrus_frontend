import type { Routes } from "@angular/router";
import { ProfilePageComponent } from "./profile-page.component";
import { unsavedChangesGuard } from "./unsaved-changes.guard";

const routes: Routes = [{ path: "", component: ProfilePageComponent, canDeactivate: [unsavedChangesGuard] }];

export default routes;
