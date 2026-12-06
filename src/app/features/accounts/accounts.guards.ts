import { inject } from "@angular/core";
import { Router, type CanActivateFn } from "@angular/router";
import { AuthService } from "@app/core/auth";
import { createUnsavedChangesGuard } from "@app/shared";
import { ACCOUNT_TEXTS } from "./accounts-texts";

export const writeAccessGuard: CanActivateFn = () =>
    inject(AuthService).role() === "READER" ? inject(Router).createUrlTree(["/cuentas"]) : true;

export const unsavedAccountChangesGuard = createUnsavedChangesGuard(ACCOUNT_TEXTS);
