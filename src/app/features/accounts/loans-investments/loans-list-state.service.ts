import { Injectable, effect, inject, untracked } from "@angular/core";
import { ApiError } from "@app/core/api";
import { AuthService } from "@app/core/auth";
import { ActiveGroup } from "@app/core/groups";
import { liveRefresh } from "@app/core/realtime";
import { Block, onModalOutcome } from "@app/shared";
import { LoansApi, type LoansQuery } from "./loans-api.service";
import type { LoanPage } from "./loans-investments-model";

function isForbidden(error: unknown): boolean {
    return error instanceof ApiError && error.status === 403;
}

// Vive con /prestamos: al salir se destruye y nada se conserva entre visitas.
@Injectable()
export class LoansListState {
    private readonly api = inject(LoansApi);
    private readonly active = inject(ActiveGroup);
    private readonly auth = inject(AuthService);
    private scope = this.key();
    private query: LoansQuery | null = null;

    readonly list = new Block<LoanPage>((error) => {
        const id = this.active.activeId();
        if (id !== null && isForbidden(error)) {
            this.active.drop(id);
        }
    });

    constructor() {
        effect(() => {
            const key = this.key();
            untracked(() => {
                this.sync(key);
            });
        });
        liveRefresh({
            kinds: ["balance"],
            scope: () => this.active.activeId(),
            reload: () => {
                this.refreshSilently();
            },
        });
        onModalOutcome(["loan-saved"], () => {
            this.refreshSilently();
        });
    }

    load(query: LoansQuery): void {
        const id = this.activeId();
        if (id !== null) {
            this.query = query;
            this.list.load(this.api.list(id, query));
        }
    }

    reload(): void {
        const id = this.activeId();
        if (id !== null && this.query !== null && !this.list.loading()) {
            this.list.load(this.api.list(id, this.query));
        }
    }

    busy(): boolean {
        return this.list.loading();
    }

    // Recarga sin esqueleto y conservando lo mostrado si falla.
    private refreshSilently(): void {
        const id = this.activeId();
        if (id !== null && this.query !== null && this.list.state().status === "ready") {
            this.list.refresh(this.api.list(id, this.query));
        }
    }

    private activeId(): string | null {
        const id = this.active.activeId();
        if (id !== null) {
            this.sync(this.key());
        }
        return id;
    }

    private key(): string {
        return `${this.auth.user()?.id ?? ""}|${this.active.activeId() ?? ""}`;
    }

    private sync(key: string): void {
        if (key !== this.scope) {
            this.scope = key;
            this.list.reset();
            this.query = null;
        }
    }
}
