import { inject } from "@angular/core";
import { Router, type CanActivateFn } from "@angular/router";
import { AuthService } from "@app/core/auth";
import { createUnsavedChangesGuard, ToastService } from "@app/shared";
import { REPORTS_TEXTS } from "./reports-texts";

// El rol de grupo lo resuelve la propia página con el roster del hogar activo; aquí solo el rol global, que ya basta para negar.
export const budgetWriteGuard: CanActivateFn = () => {
    if (inject(AuthService).role() !== "READER") {
        return true;
    }
    inject(ToastService).show({ variant: "warning", message: REPORTS_TEXTS.form.readOnly });
    return inject(Router).createUrlTree(["/presupuestos"]);
};

export const unsavedBudgetGuard = createUnsavedChangesGuard(REPORTS_TEXTS.form);
