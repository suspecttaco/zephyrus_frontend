import { Injectable, inject } from "@angular/core";
import { Router } from "@angular/router";
import { ApiClient } from "@app/core/api";
import { AuthService } from "@app/core/auth";
import { ToastService } from "@app/shared";
import { firstValueFrom } from "rxjs";
import { ADMIN_TEXTS } from "./admin-texts";

export type AccessCheck = "demoted" | "still-admin" | "unknown";

// El servidor aplica un cambio de rol al instante y no avisa a la persona afectada: un 403 es la señal para comprobarlo.
@Injectable({ providedIn: "root" })
export class AdminAccess {
    private readonly api = inject(ApiClient);
    private readonly auth = inject(AuthService);
    private readonly router = inject(Router);
    private readonly toast = inject(ToastService);
    private pending: Promise<AccessCheck> | null = null;

    handleForbidden(): Promise<AccessCheck> {
        this.pending ??= this.check().finally(() => {
            this.pending = null;
        });
        return this.pending;
    }

    private async check(): Promise<AccessCheck> {
        try {
            const user = await firstValueFrom(this.api.get("/auth/me"));
            this.auth.updateUser(user);
            if (user.role === "HOUSEHOLD_ADMIN") {
                return "still-admin";
            }
            this.toast.show({ variant: "warning", message: ADMIN_TEXTS.demoted });
            await this.router.navigateByUrl("/");
            return "demoted";
        } catch {
            return "unknown";
        }
    }
}
