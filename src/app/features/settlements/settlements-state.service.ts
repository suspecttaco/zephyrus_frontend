import { Injectable, effect, inject, untracked } from "@angular/core";
import { ApiError } from "@app/core/api";
import { AuthService } from "@app/core/auth";
import { BalancesApi, type DebtPayment, type DirectBalance } from "@app/core/balances";
import { ActiveGroup } from "@app/core/groups";
import { liveRefresh } from "@app/core/realtime";
import { SettlementsApi, type SettlementPage, type SettlementsQuery } from "@app/core/settlements";
import { Block, onModalOutcome } from "@app/shared";
import { map } from "rxjs";

export type SettlementsBlock = "direct" | "plan" | "list";

function isMissing(error: unknown): boolean {
    return error instanceof ApiError && (error.status === 403 || error.status === 404);
}

// Vive con la pantalla principal: al salir de /liquidaciones se destruye y nada se conserva entre visitas.
@Injectable()
export class SettlementsState {
    private readonly balances = inject(BalancesApi);
    private readonly settlements = inject(SettlementsApi);
    private readonly active = inject(ActiveGroup);
    private readonly auth = inject(AuthService);
    private scope: string;
    private query: SettlementsQuery | null = null;

    // Solo `balance` decide descartar el hogar: los demás bloques pueden fallar sin que el hogar deje de existir.
    readonly direct = new Block<DirectBalance[]>((error) => {
        const id = this.active.activeId();
        if (id !== null && isMissing(error)) {
            this.active.drop(id);
        }
    });
    readonly plan = new Block<DebtPayment[]>();
    readonly list = new Block<SettlementPage>();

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
        onModalOutcome(["settlement-saved"], () => {
            this.refreshAll();
        });
    }

    // Recarga en silencio los bloques que ya están a la vista: sin esqueleto y conservando lo mostrado si falla.
    refreshAll(): void {
        const id = this.activeId();
        if (id === null) {
            return;
        }
        if (this.direct.state().status === "ready") {
            this.direct.refresh(this.balances.direct(id).pipe(map(({ data }) => data)));
        }
        if (this.plan.state().status === "ready") {
            this.plan.refresh(this.balances.plan(id).pipe(map(({ data }) => data)));
        }
        if (this.list.state().status === "ready" && this.query !== null) {
            this.list.refresh(this.settlements.list(id, this.query));
        }
    }

    loadBalances(): void {
        const id = this.activeId();
        if (id !== null) {
            this.loadDirect(id);
            this.loadPlan(id);
        }
    }

    loadList(query: SettlementsQuery): void {
        const id = this.activeId();
        if (id !== null) {
            this.query = query;
            this.list.load(this.settlements.list(id, query));
        }
    }

    reload(block: SettlementsBlock): void {
        const id = this.activeId();
        if (id === null) {
            return;
        }
        if (block === "direct") {
            this.loadDirect(id);
        } else if (block === "plan") {
            this.loadPlan(id);
        } else if (this.query !== null) {
            this.list.load(this.settlements.list(id, this.query));
        }
    }

    // «Actualizar» no duplica un pedido que ya va en vuelo.
    reloadAll(): void {
        for (const block of ["direct", "plan", "list"] as const) {
            if (!this[block].loading()) {
                this.reload(block);
            }
        }
    }

    busy(): boolean {
        return this.direct.loading() || this.plan.loading() || this.list.loading();
    }

    reset(): void {
        this.direct.reset();
        this.plan.reset();
        this.list.reset();
        this.query = null;
    }

    private loadDirect(id: string): void {
        this.direct.load(this.balances.direct(id).pipe(map(({ data }) => data)));
    }

    private loadPlan(id: string): void {
        this.plan.load(this.balances.plan(id).pipe(map(({ data }) => data)));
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
