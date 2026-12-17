import { inject } from "@angular/core";
import { Router, type CanActivateFn } from "@angular/router";
import { AuthService } from "@app/core/auth";
import { createUnsavedChangesGuard, ToastService } from "@app/shared";
import { LI_TEXTS } from "./loans-investments-texts";

// El rol de grupo (lector, administración) lo resuelve la propia página con el roster del hogar activo.
export const loanWriteGuard: CanActivateFn = () => {
    if (inject(AuthService).role() !== "READER") {
        return true;
    }
    inject(ToastService).show({ variant: "warning", message: LI_TEXTS.loanForm.readOnly });
    return inject(Router).createUrlTree(["/prestamos"]);
};

export const investmentCreateGuard: CanActivateFn = () => {
    if (inject(AuthService).role() !== "READER") {
        return true;
    }
    inject(ToastService).show({ variant: "warning", message: LI_TEXTS.investmentForm.readOnly });
    return inject(Router).createUrlTree(["/inversiones"]);
};

export const unsavedLoanGuard = createUnsavedChangesGuard(LI_TEXTS.loanForm);
export const unsavedInvestmentGuard = createUnsavedChangesGuard(LI_TEXTS.investmentForm);
