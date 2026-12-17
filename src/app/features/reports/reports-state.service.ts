import { Injectable, effect, inject, signal, untracked } from "@angular/core";
import { ApiError } from "@app/core/api";
import { AuthService } from "@app/core/auth";
import { ActiveGroup } from "@app/core/groups";
import { Block } from "@app/shared";
import { tap, type Observable } from "rxjs";
import type { AnalyticsReport, BalanceReport, DistributionReport, MonthlyReport } from "./reports-model";
import { ReportsApi } from "./reports-api.service";
import type { ReportView } from "./reports-params";
import type { PeriodQuery } from "./reports-time";

interface ViewData {
    mensual: MonthlyReport;
    balance: BalanceReport;
    distribucion: DistributionReport;
    analitica: AnalyticsReport;
}

interface Slot<T> {
    block: Block<T>;
    signature: string | null;
    query: PeriodQuery | null;
}

function isForbidden(error: unknown): boolean {
    return error instanceof ApiError && error.status === 403;
}

// Un Block por vista: cambiar de pestaña no repite una consulta ya resuelta para el mismo periodo, hogar y usuario.
// No es caché persistente: vive con la ruta y «Actualizar» o cambiar de periodo, hogar o usuario lo invalida.
@Injectable()
export class ReportsState {
    private readonly api = inject(ReportsApi);
    private readonly active = inject(ActiveGroup);
    private readonly auth = inject(AuthService);
    private scope = this.key();

    private readonly drop = (error: unknown): void => {
        const id = this.active.activeId();
        if (id !== null && isForbidden(error)) {
            this.active.drop(id);
        }
    };

    private readonly slots: { [K in ReportView]: Slot<ViewData[K]> } = {
        mensual: this.slot<MonthlyReport>(),
        balance: this.slot<BalanceReport>(),
        distribucion: this.slot<DistributionReport>(),
        analitica: this.slot<AnalyticsReport>(),
    };
    private readonly stamps = signal<Partial<Record<ReportView, Date>>>({});

    readonly monthly = this.slots.mensual.block;
    readonly balance = this.slots.balance.block;
    readonly distribution = this.slots.distribucion.block;
    readonly analytics = this.slots.analitica.block;

    constructor() {
        effect(() => {
            const key = this.key();
            untracked(() => {
                this.sync(key);
            });
        });
    }

    block<K extends ReportView>(view: K): Block<ViewData[K]> {
        return this.slots[view].block;
    }

    // Hora con que llegó la respuesta, para cuando el servidor no entrega `asOf`.
    receivedAt(view: ReportView): Date | null {
        return this.stamps()[view] ?? null;
    }

    busy(view: ReportView): boolean {
        return this.slots[view].block.loading();
    }

    // Pide la vista solo si su consulta no es la que ya está resuelta o en vuelo.
    load(view: ReportView, query: PeriodQuery): void {
        const id = this.active.activeId();
        const month = query.mes ?? "";
        if (view !== "mensual" && id === null) {
            return;
        }
        this.sync(this.key());
        const signature = `${id ?? ""}|${month}|${query.from ?? ""}|${query.to ?? ""}`;
        const slot = this.slots[view] as unknown as Slot<unknown>;
        const status = slot.block.state().status;
        if (slot.signature === signature && (status === "ready" || status === "loading")) {
            return;
        }
        this.start(view, signature, query);
    }

    // «Actualizar»: la vista visible se repite conservando lo mostrado y las demás se olvidan.
    refresh(view: ReportView): void {
        for (const other of Object.keys(this.slots) as ReportView[]) {
            if (other !== view) {
                this.forget(other);
            }
        }
        const slot = this.slots[view] as unknown as Slot<unknown>;
        if (slot.query !== null && slot.signature !== null && !slot.block.loading()) {
            this.start(view, slot.signature, slot.query);
        }
    }

    private start(view: ReportView, signature: string, query: PeriodQuery): void {
        const id = this.active.activeId();
        const slot = this.slots[view] as unknown as Slot<unknown>;
        slot.signature = signature;
        slot.query = query;
        const source = this.source(view, id, query).pipe(
            tap(() => {
                this.stamps.update((stamps) => ({ ...stamps, [view]: new Date() }));
            }),
        );
        slot.block.load(source);
    }

    private source(view: ReportView, id: string | null, query: PeriodQuery): Observable<unknown> {
        const groupId = id ?? "";
        switch (view) {
            case "mensual":
                return this.api.monthly(query.mes ?? "", id);
            case "balance":
                return this.api.balance(groupId, query);
            case "distribucion":
                return this.api.distribution(groupId, query);
            case "analitica":
                return this.api.analytics(groupId, query);
        }
    }

    private slot<T>(): Slot<T> {
        return { block: new Block<T>(this.drop), signature: null, query: null };
    }

    private forget(view: ReportView): void {
        const slot = this.slots[view] as unknown as Slot<unknown>;
        slot.block.reset();
        slot.signature = null;
        slot.query = null;
    }

    private key(): string {
        return `${this.auth.user()?.id ?? ""}|${this.active.activeId() ?? ""}`;
    }

    private sync(key: string): void {
        if (key !== this.scope) {
            this.scope = key;
            for (const view of Object.keys(this.slots) as ReportView[]) {
                this.forget(view);
            }
            this.stamps.set({});
        }
    }
}
