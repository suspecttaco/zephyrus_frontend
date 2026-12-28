import { Injectable, inject } from "@angular/core";
import { ApiClient, type components } from "@app/core/api";
import type { SupportStatus } from "./support-model";

export interface SupportListQuery {
    page: number;
    limit: number;
    usuarioId?: string;
    estado?: SupportStatus;
}

export type PasswordLinkBody = components["schemas"]["SupportPasswordLinkRequest"];
export type EmailChangeBody = components["schemas"]["SupportEmailChangeRequest"];

@Injectable({ providedIn: "root" })
export class SupportApi {
    private readonly api = inject(ApiClient);

    account(id: string) {
        return this.api.get("/soporte/usuarios/{id}", { params: { path: { id } } });
    }

    sendPasswordLink(id: string, body: PasswordLinkBody) {
        return this.api.post("/soporte/usuarios/{id}/enlace-contrasena", { params: { path: { id } }, body });
    }

    requestEmailChange(id: string, body: EmailChangeBody) {
        return this.api.post("/soporte/usuarios/{id}/cambio-correo", { params: { path: { id } }, body });
    }

    requests(query: SupportListQuery) {
        return this.api.get("/soporte/solicitudes", { params: { query } });
    }

    cancelRequest(id: string) {
        return this.api.delete("/soporte/solicitudes/{id}", { params: { path: { id } } });
    }

    confirmEmailChange(token: string) {
        return this.api.post("/auth/email-change/confirm", { body: { token } });
    }

    cancelEmailChangeByToken(token: string) {
        return this.api.post("/auth/email-change/cancel", { body: { token } });
    }

    ownEmailChange() {
        return this.api.get("/auth/email-change");
    }

    cancelOwnEmailChange() {
        return this.api.delete("/auth/email-change");
    }
}
