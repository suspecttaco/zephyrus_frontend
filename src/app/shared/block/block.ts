import { computed, signal } from "@angular/core";
import type { Observable } from "rxjs";

export type BlockStatus = "idle" | "loading" | "ready" | "error";

export interface BlockState<T> {
    status: BlockStatus;
    data: T | null;
    error: unknown;
}

export class Block<T> {
    private readonly current = signal<BlockState<T>>({ status: "idle", data: null, error: null });
    private attempt = 0;

    readonly state = this.current.asReadonly();
    readonly loading = computed(() => this.current().status === "loading");

    constructor(private readonly onError?: (error: unknown) => void) {}

    // Cada pedido nuevo invalida a los anteriores: una respuesta tardía nunca pisa a la actual.
    load(source: Observable<T>): void {
        const attempt = ++this.attempt;
        this.current.update((state) => ({ status: "loading", data: state.data, error: null }));
        source.subscribe({
            next: (data) => {
                if (attempt === this.attempt) {
                    this.current.set({ status: "ready", data, error: null });
                }
            },
            error: (error: unknown) => {
                if (attempt === this.attempt) {
                    this.current.set({ status: "error", data: null, error });
                    this.onError?.(error);
                }
            },
        });
    }

    // Recarga sin parpadeo: no toca el estado mientras espera y un fallo conserva los datos visibles; una carga en curso manda.
    refresh(source: Observable<T>, onFailure?: (error: unknown) => void): void {
        const { status } = this.current();
        if (status === "idle" || status === "error") {
            this.load(source);
            return;
        }
        if (status === "loading") {
            return;
        }
        const attempt = ++this.attempt;
        source.subscribe({
            next: (data) => {
                if (attempt === this.attempt) {
                    this.current.set({ status: "ready", data, error: null });
                }
            },
            error: (error: unknown) => {
                if (attempt === this.attempt) {
                    onFailure?.(error);
                }
            },
        });
    }

    // Cambia los datos ya cargados (cambios optimistas) sin tocar el estado ni invalidar pedidos en curso.
    update(change: (data: T) => T): void {
        this.current.update((state) => (state.data === null ? state : { ...state, data: change(state.data) }));
    }

    reset(): void {
        this.attempt++;
        this.current.set({ status: "idle", data: null, error: null });
    }
}
