import { Injectable, computed, signal, type Signal } from "@angular/core";

export interface HeaderRefreshAction {
    run: () => void;
    busy: Signal<boolean>;
    label: Signal<string>;
}

// La cabecera del shell no conoce la vista: la vista que se puede refrescar se conecta mientras está en pantalla.
@Injectable({ providedIn: "root" })
export class HeaderRefresh {
    private readonly current = signal<HeaderRefreshAction | null>(null);

    readonly available = computed(() => this.current() !== null);
    readonly busy = computed(() => this.current()?.busy() ?? false);
    readonly label = computed(() => this.current()?.label() ?? "");

    connect(action: HeaderRefreshAction): () => void {
        this.current.set(action);
        return () => {
            if (this.current() === action) {
                this.current.set(null);
            }
        };
    }

    run(): void {
        this.current()?.run();
    }
}
