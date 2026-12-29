import { Injectable, inject } from "@angular/core";
import { ApiClient, type components } from "../api";

export type NewInvitation = components["schemas"]["NewInvitation"];
export type PendingInvitation = components["schemas"]["InvitationList"]["data"][number];
export type InvitationPreview = components["schemas"]["InvitationPreview"];
export type InvitationRole = NewInvitation["role"];

@Injectable({ providedIn: "root" })
export class InvitationsApi {
    private readonly api = inject(ApiClient);

    list(groupId: string) {
        return this.api.get("/grupohogares/{id}/invitaciones", { params: { path: { id: groupId } } });
    }

    create(groupId: string, role: InvitationRole) {
        return this.api.post("/grupohogares/{id}/invitaciones", {
            params: { path: { id: groupId } },
            body: { role },
        });
    }

    revoke(groupId: string, invitationId: string) {
        return this.api.delete("/grupohogares/{id}/invitaciones/{invitationId}", {
            params: { path: { id: groupId, invitationId } },
        });
    }

    // El código viaja solo en el cuerpo: en la ruta o en la consulta quedaría en los registros.
    preview(code: string) {
        return this.api.post("/invitaciones/consultar", { body: { code } });
    }

    accept(code: string) {
        return this.api.post("/invitaciones/aceptar", { body: { code } });
    }
}
