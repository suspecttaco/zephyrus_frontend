import { inject } from "@angular/core";
import { Router, type CanActivateFn } from "@angular/router";
import { AuthService } from "@app/core/auth";
import { canCreate } from "@app/core/groups";

export const groupCreateGuard: CanActivateFn = () =>
    canCreate(inject(AuthService).role()) ? true : inject(Router).createUrlTree(["/grupo"]);
