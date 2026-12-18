import { Injectable, effect, inject, untracked } from "@angular/core";
import { ApiError } from "@app/core/api";
import { AuthService } from "@app/core/auth";
import { AdminAccess } from "../admin-access.service";
import { AdminBlock } from "../admin-block";
import { AdminApi, type UsersQuery } from "../admin-api.service";
import type { UserPage, UserRecord } from "./users-model";

// Vive con la pantalla: al salir de la sección se descarta y nada se conserva entre visitas.
@Injectable()
export class UsersState {
    private readonly api = inject(AdminApi);
    private readonly access = inject(AdminAccess);
    private readonly auth = inject(AuthService);
    private query: UsersQuery | null = null;
    private scope: string | null = this.auth.user()?.id ?? null;

    readonly list = new AdminBlock<UserPage>((error) => {
        if (error instanceof ApiError && error.status === 403) {
            void this.access.handleForbidden();
        }
    });

    constructor() {
        effect(() => {
            const id = this.auth.user()?.id ?? null;
            untracked(() => {
                if (id !== this.scope) {
                    this.scope = id;
                    this.list.reset();
                    this.query = null;
                }
            });
        });
    }

    load(query: UsersQuery): void {
        this.query = query;
        this.list.load(this.api.users(query));
    }

    reload(): void {
        if (this.query !== null) {
            this.list.reload(this.api.users(this.query));
        }
    }

    applyRole(updated: UserRecord): void {
        this.list.update((page) => ({
            ...page,
            data: page.data.map((row) => (row.id === updated.id ? updated : row)),
        }));
    }
}
