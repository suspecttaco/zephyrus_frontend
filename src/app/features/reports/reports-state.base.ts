import { effect, signal, untracked } from "@angular/core";
import { Block } from "@app/shared";
import { tap, type Observable } from "rxjs";
import type { ReportView } from "./reports-params";
import type { PeriodQuery } from "./reports-time";

interface Slot {
    block: Block<unknown>;
    signature: string | null;
    query: PeriodQuery | null;
}

// Un Block por vista: cambiar de pestaña no repite una consulta ya resuelta para el mismo periodo y alcance.
// No es caché persistente: vive con la ruta y «Actualizar» o cambiar de periodo o de alcance lo invalida.
export abstract class ReportsStateBase<V extends ReportView> {
    private readonly slots = new Map<V, Slot>();
    private readonly stamps = signal<Partial<Record<ReportView, Date>>>({});
    private scope: string | null = null;

    constructor() {
        effect(() => {
            const key = this.key();
            untracked(() => {
                this.sync(key);
            });
        });
    }

    // De quién son los datos: si cambia, lo cargado deja de valer.
    protected abstract key(): string;
    protected abstract source(view: V, query: PeriodQuery): Observable<unknown>;

    protected available(): boolean {
        return true;
    }

    protected failed(_error: unknown): void {
        return;
    }

    protected blockOf<T>(view: V): Block<T> {
        return this.slot(view).block as Block<T>;
    }

    // Hora con que llegó la respuesta, para cuando el servidor no entrega `asOf`.
    receivedAt(view: V): Date | null {
        return this.stamps()[view] ?? null;
    }

    busy(view: V): boolean {
        return this.slot(view).block.loading();
    }

    // Pide la vista solo si su consulta no es la que ya está resuelta o en vuelo.
    load(view: V, query: PeriodQuery): void {
        if (!this.available()) {
            return;
        }
        this.sync(this.key());
        const signature = `${this.key()}|${query.mes ?? ""}|${query.from ?? ""}|${query.to ?? ""}`;
        const slot = this.slot(view);
        const status = slot.block.state().status;
        if (slot.signature === signature && (status === "ready" || status === "loading")) {
            return;
        }
        this.start(view, signature, query);
    }

    // «Actualizar»: la vista visible se repite conservando lo mostrado y las demás se olvidan.
    refresh(view: V): void {
        for (const [other, slot] of this.slots) {
            if (other !== view) {
                this.forget(slot);
            }
        }
        const slot = this.slot(view);
        if (slot.query !== null && slot.signature !== null && !slot.block.loading()) {
            this.start(view, slot.signature, slot.query);
        }
    }

    private start(view: V, signature: string, query: PeriodQuery): void {
        const slot = this.slot(view);
        slot.signature = signature;
        slot.query = query;
        slot.block.load(
            this.source(view, query).pipe(
                tap(() => {
                    this.stamps.update((stamps) => ({ ...stamps, [view]: new Date() }));
                }),
            ),
        );
    }

    private slot(view: V): Slot {
        let slot = this.slots.get(view);
        if (slot === undefined) {
            slot = {
                block: new Block<unknown>((error) => {
                    this.failed(error);
                }),
                signature: null,
                query: null,
            };
            this.slots.set(view, slot);
        }
        return slot;
    }

    private forget(slot: Slot): void {
        slot.block.reset();
        slot.signature = null;
        slot.query = null;
    }

    private sync(key: string): void {
        if (this.scope !== null && key !== this.scope) {
            for (const slot of this.slots.values()) {
                this.forget(slot);
            }
            this.stamps.set({});
        }
        this.scope = key;
    }
}
