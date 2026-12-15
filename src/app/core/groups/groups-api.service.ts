import { Injectable, inject } from "@angular/core";
import { ApiClient } from "../api";
import type { GroupRole } from "./group-model";

export interface GroupBody {
    name: string;
    description?: string | null;
}

export type GroupSortBy = "id" | "name" | "createdAt" | "updatedAt";

@Injectable({ providedIn: "root" })
export class GroupsApi {
    private readonly api = inject(ApiClient);

    list(page = 1, limit = 20, sortBy: GroupSortBy = "name", order: "asc" | "desc" = "asc") {
        return this.api.get("/grupohogares", { params: { query: { page, limit, sortBy, order } } });
    }

    get(id: string) {
        return this.api.get("/grupohogares/{id}", { params: { path: { id } } });
    }

    create(body: GroupBody) {
        return this.api.post("/grupohogares", { body });
    }

    update(id: string, body: Partial<GroupBody>) {
        return this.api.patch("/grupohogares/{id}", { params: { path: { id } }, body });
    }

    remove(id: string) {
        return this.api.delete("/grupohogares/{id}", { params: { path: { id } } });
    }

    members(id: string) {
        return this.api.get("/grupohogares/{id}/miembros", { params: { path: { id } } });
    }

    addMember(id: string, body: { userId: string; role: GroupRole }) {
        return this.api.post("/grupohogares/{id}/miembros", { params: { path: { id } }, body });
    }

    setRole(id: string, userId: string, role: GroupRole) {
        return this.api.patch("/grupohogares/{id}/miembros/{usuarioId}", {
            params: { path: { id, usuarioId: userId } },
            body: { role },
        });
    }

    removeMember(id: string, userId: string) {
        return this.api.delete("/grupohogares/{id}/miembros/{usuarioId}", {
            params: { path: { id, usuarioId: userId } },
        });
    }

    users(page = 1, limit = 100) {
        return this.api.get("/usuarios", { params: { query: { page, limit, sortBy: "name", order: "asc" } } });
    }
}
