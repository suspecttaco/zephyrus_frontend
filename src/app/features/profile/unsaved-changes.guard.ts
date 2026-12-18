import { inject } from "@angular/core";
import type { CanDeactivateFn } from "@angular/router";
import { AuthService } from "@app/core/auth";
import { ConfirmDialogService } from "@app/shared";
import type { ProfilePageComponent } from "./profile-page.component";
import { PROFILE_TEXTS } from "./profile-texts";

export const unsavedChangesGuard: CanDeactivateFn<ProfilePageComponent> = (component) => {
    if (inject(AuthService).status() !== "authenticated" || !component.hasUnsavedChanges()) {
        return true;
    }
    const confirmation = inject(ConfirmDialogService).confirm({
        title: PROFILE_TEXTS.discardTitle,
        message: PROFILE_TEXTS.discardMessage,
        confirmLabel: PROFILE_TEXTS.discardConfirm,
        cancelLabel: PROFILE_TEXTS.discardCancel,
        destructive: true,
    });
    return confirmation.then((discard) => {
        if (discard) {
            component.discardChanges();
        }
        return discard;
    });
};
