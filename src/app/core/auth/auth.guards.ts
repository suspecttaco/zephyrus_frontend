import { inject } from "@angular/core";
import type { CanActivateFn, GuardResult, MaybeAsync } from "@angular/router";
import { Router } from "@angular/router";
import { AuthService } from "./auth.service";

export const authGuard: CanActivateFn = (_route, state) => {
    const auth = inject(AuthService);
    const router = inject(Router);
    return whenRestored(auth, () => {
        if (auth.status() === "authenticated") {
            return true;
        }
        const retorno = state.url === "/" ? null : state.url;
        return router.createUrlTree(["/acceso"], { queryParams: { retorno } });
    });
};

export const anonymousGuard: CanActivateFn = () => {
    const auth = inject(AuthService);
    const router = inject(Router);
    return whenRestored(auth, () => (auth.status() === "authenticated" ? router.createUrlTree(["/"]) : true));
};

function whenRestored(auth: AuthService, evaluate: () => GuardResult): MaybeAsync<GuardResult> {
    return auth.restorePhase() === "done" ? evaluate() : auth.ready.then(evaluate);
}
