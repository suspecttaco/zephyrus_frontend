import { inject } from "@angular/core";
import type { CanDeactivateFn } from "@angular/router";
import { AuthService } from "@app/core/auth";
import { ConfirmDialogService } from "../dialog/confirm-dialog.service";

export interface HasUnsavedChanges {
    hasUnsavedChanges(): boolean;
}

export interface UnsavedChangesTexts {
    discardTitle: string;
    discardMessage: string;
    discardConfirm: string;
    discardCancel: string;
}

export function createUnsavedChangesGuard(texts: UnsavedChangesTexts): CanDeactivateFn<HasUnsavedChanges> {
    return (component) => {
        if (inject(AuthService).status() !== "authenticated" || !component.hasUnsavedChanges()) {
            return true;
        }
        return inject(ConfirmDialogService).confirm({
            title: texts.discardTitle,
            message: texts.discardMessage,
            confirmLabel: texts.discardConfirm,
            cancelLabel: texts.discardCancel,
            destructive: true,
        });
    };
}
