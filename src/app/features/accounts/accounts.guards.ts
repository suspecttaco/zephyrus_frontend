import { inject } from "@angular/core";
import { Router, type CanActivateFn, type CanDeactivateFn } from "@angular/router";
import { AuthService } from "@app/core/auth";
import { ConfirmDialogService } from "@app/shared";
import { ACCOUNT_TEXTS } from "./accounts-texts";

export interface HasUnsavedChanges {
    hasUnsavedChanges(): boolean;
}

export const writeAccessGuard: CanActivateFn = () =>
    inject(AuthService).role() === "READER" ? inject(Router).createUrlTree(["/cuentas"]) : true;

export const unsavedAccountChangesGuard: CanDeactivateFn<HasUnsavedChanges> = (component) => {
    if (inject(AuthService).status() !== "authenticated" || !component.hasUnsavedChanges()) {
        return true;
    }
    return inject(ConfirmDialogService).confirm({
        title: ACCOUNT_TEXTS.discardTitle,
        message: ACCOUNT_TEXTS.discardMessage,
        confirmLabel: ACCOUNT_TEXTS.discardConfirm,
        cancelLabel: ACCOUNT_TEXTS.discardCancel,
        destructive: true,
    });
};
