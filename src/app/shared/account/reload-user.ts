import { inject } from "@angular/core";
import { ApiClient } from "@app/core/api";
import { AuthService } from "@app/core/auth";
import { firstValueFrom } from "rxjs";

export function injectReloadUser(): () => Promise<void> {
    const api = inject(ApiClient);
    const auth = inject(AuthService);
    return async () => {
        const user = await firstValueFrom(api.get("/auth/me"));
        // Si entretanto cambió la sesión, la respuesta es de otra cuenta.
        if (user.id === auth.user()?.id) {
            auth.updateUser(user);
        }
    };
}
