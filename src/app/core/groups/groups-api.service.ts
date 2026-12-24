import { Injectable, inject } from "@angular/core";
import { defer, tap, type Observable } from "rxjs";
import { ApiClient } from "../api";
import type { GroupRole, Member } from "./group-model";
import { MemberIdentities } from "./member-identities.service";

export type NewMember = { userId: string } | { email: string };

export interface GroupBody {
    name: string;
    description?: string | null;
}

export type GroupSortBy = "id" | "name" | "createdAt" | "updatedAt";

@Injectable({ providedIn: "root" })
export class GroupsApi {
    private readonly api = inject(ApiClient);
    private readonly identities = inject(MemberIdentities);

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
        return this.learning(
            this.api.get("/grupohogares/{id}/miembros", { params: { path: { id } } }),
            (page) => page.data,
        );
    }

    addMember(id: string, body: NewMember & { role: GroupRole }) {
        return this.learning(
            this.api.post("/grupohogares/{id}/miembros", { params: { path: { id } }, body }),
            (member) => [member],
        );
    }

    setRole(id: string, userId: string, role: GroupRole) {
        return this.learning(
            this.api.patch("/grupohogares/{id}/miembros/{usuarioId}", {
                params: { path: { id, usuarioId: userId } },
                body: { role },
            }),
            (member) => [member],
        );
    }

    removeMember(id: string, userId: string) {
        return this.api.delete("/grupohogares/{id}/miembros/{usuarioId}", {
            params: { path: { id, usuarioId: userId } },
        });
    }

    users(page = 1, limit = 100) {
        return this.api.get("/usuarios", { params: { query: { page, limit, sortBy: "name", order: "asc" } } });
    }

    // Toda respuesta con miembros enseña sus nombres: las pantallas que ya los cargan no necesitan nada más.
    private learning<T>(source: Observable<T>, members: (value: T) => readonly Member[]): Observable<T> {
        return defer(() => {
            const session = this.identities.session();
            return source.pipe(
                tap((value) => {
                    this.identities.record(members(value), session);
                }),
            );
        });
    }
}
