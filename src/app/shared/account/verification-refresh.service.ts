import { DOCUMENT } from "@angular/common";
import { DestroyRef, Injectable, inject } from "@angular/core";
import { AuthService } from "@app/core/auth";
import { injectReloadUser } from "./reload-user";

export const VERIFICATION_REFRESH_MS = 30_000;

// Quien confirma el correo en otra pestaña o en el teléfono no debe seguir viendo el aviso al volver.
@Injectable({ providedIn: "root" })
export class VerificationRefresh {
    private readonly auth = inject(AuthService);
    private readonly document = inject(DOCUMENT);
    private readonly reload = injectReloadUser();
    private last = 0;

    constructor() {
        const onVisibility = () => {
            this.refresh();
        };
        this.document.addEventListener("visibilitychange", onVisibility);
        inject(DestroyRef).onDestroy(() => {
            this.document.removeEventListener("visibilitychange", onVisibility);
        });
    }

    private refresh(): void {
        if (
            this.document.visibilityState !== "visible" ||
            this.auth.user()?.emailVerified !== false ||
            Date.now() - this.last < VERIFICATION_REFRESH_MS
        ) {
            return;
        }
        this.last = Date.now();
        // Si falla, el aviso sigue como estaba y se reintenta en la siguiente vuelta.
        void this.reload().catch(() => undefined);
    }
}
