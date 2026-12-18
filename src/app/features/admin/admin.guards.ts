import { inject } from "@angular/core";
import { Router, type CanActivateFn } from "@angular/router";
import { AuthService } from "@app/core/auth";
import { ToastService } from "@app/shared";
import { ADMIN_TEXTS } from "./admin-texts";

// Ocultar el menú es ergonomía; la seguridad es del servidor. Aquí solo se evita cargar pantallas que acabarían en 403.
export const adminGuard: CanActivateFn = () => {
    if (inject(AuthService).role() === "HOUSEHOLD_ADMIN") {
        return true;
    }
    inject(ToastService).show({ variant: "warning", message: ADMIN_TEXTS.notAdmin });
    return inject(Router).createUrlTree(["/"]);
};
