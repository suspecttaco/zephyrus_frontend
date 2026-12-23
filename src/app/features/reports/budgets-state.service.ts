import { Injectable, effect, inject, untracked } from "@angular/core";
import { ApiError } from "@app/core/api";
import { AuthService } from "@app/core/auth";
import { ActiveGroup } from "@app/core/groups";
import { liveRefresh } from "@app/core/realtime";
import { Block, onModalOutcome } from "@app/shared";
import { BudgetsApi } from "./budgets-api.service";
import type { BudgetPage, BudgetReport } from "./reports-model";
import { ReportsApi } from "./reports-api.service";

function isForbidden(error: unknown): boolean {
    return error instanceof ApiError && error.status === 403;
}

// Vive con /presupuestos: al salir se destruye y nada se conserva entre visitas.
@Injectable()
export class BudgetsState {
    private readonly reports = inject(ReportsApi);
    private readonly budgets = inject(BudgetsApi);
    private readonly active = inject(ActiveGroup);
    private readonly auth = inject(AuthService);
    private scope = this.key();
    private month: string | null = null;
    private page: number | null = null;

    private readonly drop = (error: unknown): void => {
        const id = this.active.activeId();
        if (id !== null && isForbidden(error)) {
            this.active.drop(id);
        }
    };

    readonly report = new Block<BudgetReport>(this.drop);
    readonly all = new Block<BudgetPage>(this.drop);

    constructor() {
        effect(() => {
            const key = this.key();
            untracked(() => {
                this.sync(key);
            });
        });
        // Tras el alta desde el modal: recarga sin esqueleto lo que esté a la vista.
        onModalOutcome(["budget-saved"], () => {
            this.refreshSilently();
            const id = this.activeId();
            if (id !== null && this.page !== null && this.all.state().status === "ready") {
                this.all.refresh(this.budgets.list(id, this.page));
            }
        });
        liveRefresh({
            kinds: ["balance"],
            scope: () => this.active.activeId(),
            reload: () => {
                this.refreshSilently();
            },
        });
    }

    loadMonth(month: string): void {
        const id = this.activeId();
        if (id !== null) {
            this.month = month;
            this.page = null;
            this.all.reset();
            this.report.load(this.reports.budget(id, { mes: month }));
        }
    }

    loadAll(page: number): void {
        const id = this.activeId();
        if (id !== null) {
            this.page = page;
            this.month = null;
            this.report.reset();
            this.all.load(this.budgets.list(id, page));
        }
    }

    // «Actualizar» no duplica un pedido en vuelo y conserva lo mostrado hasta que llegue la respuesta nueva.
    reload(): void {
        const id = this.activeId();
        if (id === null) {
            return;
        }
        if (this.month !== null && !this.report.loading()) {
            this.report.load(this.reports.budget(id, { mes: this.month }));
        }
        if (this.page !== null && !this.all.loading()) {
            this.all.load(this.budgets.list(id, this.page));
        }
    }

    busy(): boolean {
        return this.report.loading() || this.all.loading();
    }

    // La señal de balance solo recarga el mes: la lista de «Todos» no trae consumo.
    private refreshSilently(): void {
        const id = this.activeId();
        if (id !== null && this.month !== null && this.report.state().status === "ready") {
            this.report.refresh(this.reports.budget(id, { mes: this.month }));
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
            this.report.reset();
            this.all.reset();
            this.month = null;
            this.page = null;
        }
    }
}
