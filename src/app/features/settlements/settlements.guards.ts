import { inject } from "@angular/core";
import { Router, type CanActivateFn } from "@angular/router";
import { AuthService } from "@app/core/auth";
import { createUnsavedChangesGuard, ToastService } from "@app/shared";
import { SETTLEMENT_TEXTS } from "./settlements-texts";

export const settlementWriteGuard: CanActivateFn = () => {
    if (inject(AuthService).role() !== "READER") {
        return true;
    }
    inject(ToastService).show({ variant: "warning", message: SETTLEMENT_TEXTS.readOnlyForm });
    return inject(Router).createUrlTree(["/liquidaciones"]);
};

export const unsavedSettlementGuard = createUnsavedChangesGuard(SETTLEMENT_TEXTS);
