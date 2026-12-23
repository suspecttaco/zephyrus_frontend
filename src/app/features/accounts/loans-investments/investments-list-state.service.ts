import { Injectable, effect, inject, untracked } from "@angular/core";
import { ApiError } from "@app/core/api";
import { AuthService } from "@app/core/auth";
import { ActiveGroup } from "@app/core/groups";
import { Block, onModalOutcome } from "@app/shared";
import { InvestmentsApi } from "./investments-api.service";
import type { InvestmentPage } from "./loans-investments-model";

function isForbidden(error: unknown): boolean {
    return error instanceof ApiError && error.status === 403;
}

// Las inversiones no se empujan por el canal en vivo (el servidor no lo hace): la frescura es «Actualizar» y la recarga propia.
@Injectable()
export class InvestmentsListState {
    private readonly api = inject(InvestmentsApi);
    private readonly active = inject(ActiveGroup);
    private readonly auth = inject(AuthService);
    private scope = this.key();
    private page = 1;

    readonly list = new Block<InvestmentPage>((error) => {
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
        // Recarga sin esqueleto y conservando lo mostrado si falla.
        onModalOutcome(["investment-saved"], () => {
            const id = this.activeId();
            if (id !== null && this.list.state().status === "ready") {
                this.list.refresh(this.api.list(id, { page: this.page }));
            }
        });
    }

    load(page: number): void {
        const id = this.activeId();
        if (id !== null) {
            this.page = page;
            this.list.load(this.api.list(id, { page }));
        }
    }

    reload(): void {
        const id = this.activeId();
        if (id !== null && !this.list.loading()) {
            this.list.load(this.api.list(id, { page: this.page }));
        }
    }

    busy(): boolean {
        return this.list.loading();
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
            this.page = 1;
        }
    }
}
