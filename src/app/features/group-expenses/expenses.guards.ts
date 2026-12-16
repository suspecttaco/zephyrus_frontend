import { inject } from "@angular/core";
import { Router, type CanActivateFn } from "@angular/router";
import { AuthService } from "@app/core/auth";
import { createUnsavedChangesGuard, ToastService } from "@app/shared";
import { EXPENSE_TEXTS } from "./expenses-texts";

export const expenseCreateGuard: CanActivateFn = () => {
    if (inject(AuthService).role() !== "READER") {
        return true;
    }
    inject(ToastService).show({ variant: "warning", message: EXPENSE_TEXTS.readOnlyNotice });
    return inject(Router).createUrlTree(["/gastos-grupo"]);
};

export const expenseEditGuard: CanActivateFn = (route) => {
    if (inject(AuthService).role() !== "READER") {
        return true;
    }
    inject(ToastService).show({ variant: "warning", message: EXPENSE_TEXTS.editReadOnlyNotice });
    return inject(Router).createUrlTree(["/gastos-grupo", route.paramMap.get("id") ?? ""]);
};

export const unsavedExpenseChangesGuard = createUnsavedChangesGuard(EXPENSE_TEXTS);
