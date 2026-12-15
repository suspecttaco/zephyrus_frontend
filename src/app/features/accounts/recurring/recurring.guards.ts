import { inject } from "@angular/core";
import { Router, type CanActivateFn } from "@angular/router";
import { AuthService } from "@app/core/auth";
import { createUnsavedChangesGuard } from "@app/shared";
import { RECURRING_TEXTS } from "./recurring-texts";

export const recurringWriteGuard: CanActivateFn = () =>
    inject(AuthService).role() === "READER" ? inject(Router).createUrlTree(["/pagos-recurrentes"]) : true;

export const unsavedRecurringChangesGuard = createUnsavedChangesGuard(RECURRING_TEXTS);
