import { Injectable, inject } from "@angular/core";
import { ApiClient } from "@app/core/api";
import type { GlobalRole } from "@app/core/auth";
import type { AuditAction, AuditEntity, AuditOutcome } from "./audit/audit-texts";
import type { SortDir } from "./users/users-params";

export const ADMIN_PAGE_SIZE = 20;

export interface UsersQuery {
    page: number;
    sortBy: "createdAt" | "name" | "email";
    order: SortDir;
}

export interface AuditQuery {
    page: number;
    order: SortDir;
    actor?: string;
    entidad?: AuditEntity;
    entidadId?: string;
    accion?: AuditAction;
    resultado?: AuditOutcome;
    from?: string;
    to?: string;
}

@Injectable({ providedIn: "root" })
export class AdminApi {
    private readonly api = inject(ApiClient);

    users({ page, sortBy, order }: UsersQuery) {
        return this.api.get("/usuarios", { params: { query: { page, limit: ADMIN_PAGE_SIZE, sortBy, order } } });
    }

    changeRole(id: string, role: GlobalRole) {
        return this.api.patch("/usuarios/{id}/rol", { params: { path: { id } }, body: { role } });
    }

    // Solo viaja lo activo: el servidor rechaza parámetros desconocidos y vacíos.
    auditLogs({ page, order, ...filters }: AuditQuery) {
        return this.api.get("/audit-logs", {
            params: { query: { page, limit: ADMIN_PAGE_SIZE, sortBy: "sequence", order, ...filters } },
        });
    }
}
