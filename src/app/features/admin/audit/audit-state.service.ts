import { Injectable, effect, inject, untracked } from "@angular/core";
import { ApiError } from "@app/core/api";
import { AuthService } from "@app/core/auth";
import { AdminAccess } from "../admin-access.service";
import { AdminBlock } from "../admin-block";
import { AdminApi, type AuditQuery } from "../admin-api.service";
import type { AuditPage } from "./audit-texts";

// La bitácora lleva IP y estados previos: solo vive en memoria mientras la pantalla está abierta.
@Injectable()
export class AuditState {
    private readonly api = inject(AdminApi);
    private readonly access = inject(AdminAccess);
    private readonly auth = inject(AuthService);
    private query: AuditQuery | null = null;
    private scope: string | null = this.auth.user()?.id ?? null;

    readonly list = new AdminBlock<AuditPage>((error) => {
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

    load(query: AuditQuery): void {
        this.query = query;
        this.list.load(this.api.auditLogs(query));
    }

    reload(): void {
        if (this.query !== null) {
            this.list.reload(this.api.auditLogs(this.query));
        }
    }
}
