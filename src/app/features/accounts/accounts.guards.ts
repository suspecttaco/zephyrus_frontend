import { inject } from "@angular/core";
import { Router, type CanActivateFn } from "@angular/router";
import { AuthService } from "@app/core/auth";

export const writeAccessGuard: CanActivateFn = () =>
    inject(AuthService).role() === "READER" ? inject(Router).createUrlTree(["/cuentas"]) : true;
