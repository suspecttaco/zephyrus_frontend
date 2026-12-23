import { Injectable, effect, inject, untracked } from "@angular/core";
import { ApiError } from "@app/core/api";
import { AuthService } from "@app/core/auth";
import { ActiveGroup } from "@app/core/groups";
import { liveRefresh } from "@app/core/realtime";
import {
    HouseholdDebtsApi,
    type DebtsQuery,
    type DebtSummary,
    type HouseholdDebtPage,
} from "@app/core/household-debts";
import { Block, onModalOutcome } from "@app/shared";

export type DebtsBlock = "summary" | "list";

function isMissing(error: unknown): boolean {
    return error instanceof ApiError && (error.status === 403 || error.status === 404);
}

// Vive con la pantalla principal: al salir de /deudas se destruye y nada se conserva entre visitas.
@Injectable()
export class DebtsState {
    private readonly debts = inject(HouseholdDebtsApi);
    private readonly active = inject(ActiveGroup);
    private readonly auth = inject(AuthService);
    private scope: string;
    private query: DebtsQuery | null = null;

    readonly summary = new Block<DebtSummary>();
    // Solo la lista decide descartar el hogar: el resumen puede fallar sin que el hogar deje de existir.
    readonly list = new Block<HouseholdDebtPage>((error) => {
        const id = this.active.activeId();
        if (id !== null && isMissing(error)) {
            this.active.drop(id);
        }
    });

    constructor() {
        this.scope = this.key();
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
                this.refreshAll();
            },
        });
        onModalOutcome(["expense-saved", "household-debt-saved"], () => {
            this.refreshAll();
        });
    }

    // Recarga en silencio los bloques que ya están a la vista: sin esqueleto y conservando lo mostrado si falla.
    refreshAll(): void {
        const id = this.activeId();
        if (id === null) {
            return;
        }
        if (this.summary.state().status === "ready") {
            this.summary.refresh(this.debts.summary(id));
        }
        if (this.list.state().status === "ready" && this.query !== null) {
            this.list.refresh(this.debts.list(id, this.query));
        }
    }

    loadSummary(): void {
        const id = this.activeId();
        if (id !== null) {
            this.summary.load(this.debts.summary(id));
        }
    }

    loadList(query: DebtsQuery): void {
        const id = this.activeId();
        if (id !== null) {
            this.query = query;
            this.list.load(this.debts.list(id, query));
        }
    }

    reload(block: DebtsBlock): void {
        const id = this.activeId();
        if (id === null) {
            return;
        }
        if (block === "summary") {
            this.summary.load(this.debts.summary(id));
        } else if (this.query !== null) {
            this.list.load(this.debts.list(id, this.query));
        }
    }

    // «Actualizar» no duplica un pedido que ya va en vuelo.
    reloadAll(): void {
        for (const block of ["summary", "list"] as const) {
            if (!this[block].loading()) {
                this.reload(block);
            }
        }
    }

    busy(): boolean {
        return this.summary.loading() || this.list.loading();
    }

    reset(): void {
        this.summary.reset();
        this.list.reset();
        this.query = null;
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
            this.reset();
        }
    }
}
