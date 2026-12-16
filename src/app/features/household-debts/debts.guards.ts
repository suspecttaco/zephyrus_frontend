import { inject } from "@angular/core";
import { Router, type CanActivateFn } from "@angular/router";
import { AuthService } from "@app/core/auth";
import { createUnsavedChangesGuard, ToastService } from "@app/shared";
import { DEBT_TEXTS } from "./debts-texts";

export const debtWriteGuard: CanActivateFn = () => {
    if (inject(AuthService).role() !== "READER") {
        return true;
    }
    inject(ToastService).show({ variant: "warning", message: DEBT_TEXTS.readOnlyForm });
    return inject(Router).createUrlTree(["/deudas"]);
};

export const unsavedDebtGuard = createUnsavedChangesGuard(DEBT_TEXTS);
