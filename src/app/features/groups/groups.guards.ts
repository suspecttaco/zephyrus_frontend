import { inject } from "@angular/core";
import { Router, type CanActivateFn } from "@angular/router";
import { AuthService } from "@app/core/auth";
import { canCreate } from "@app/core/groups";
import { createUnsavedChangesGuard } from "@app/shared";
import { GROUP_TEXTS } from "./groups-texts";

export const groupCreateGuard: CanActivateFn = () =>
    canCreate(inject(AuthService).role()) ? true : inject(Router).createUrlTree(["/grupo"]);

export const unsavedGroupChangesGuard = createUnsavedChangesGuard(GROUP_TEXTS);
