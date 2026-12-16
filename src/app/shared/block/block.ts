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

    reset(): void {
        this.attempt++;
        this.current.set({ status: "idle", data: null, error: null });
    }
}
