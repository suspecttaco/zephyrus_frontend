import { inject } from "@angular/core";
import type { CanActivateFn } from "@angular/router";
import { Router } from "@angular/router";
import { AuthService } from "./auth.service";

export const authGuard: CanActivateFn = (_route, state) => {
    if (inject(AuthService).status() === "authenticated") {
        return true;
    }
    const retorno = state.url === "/" ? null : state.url;
    return inject(Router).createUrlTree(["/acceso"], { queryParams: { retorno } });
};

export const anonymousGuard: CanActivateFn = () => {
    if (inject(AuthService).status() === "authenticated") {
        return inject(Router).createUrlTree(["/"]);
    }
    return true;
};
