import { Injectable, signal } from "@angular/core";

export interface HeaderAction {
    label: string;
    icon?: string;
    link?: string | readonly unknown[];
    queryParams?: Readonly<Record<string, string>>;
    // Con `run` la acción es un botón redondo solo con el icono (el texto queda como nombre accesible), como el «Actualizar» de las vistas de balances.
    run?: () => void;
    // Id del aviso que explica por qué el alta está bloqueada; con él la acción deja de navegar.
    blockedBy?: string;
}

export interface HeaderContextValue {
    title: string;
    // Sin regreso la barra lleva el isotipo que va al inicio, como las vistas de nivel superior del hogar.
    backLabel?: string;
    backLink?: string;
    action?: HeaderAction;
}

// En móvil las vistas de detalle ponen en la cabecera el regreso y su título; la cabecera del shell no conoce la vista, la vista se conecta mientras está en pantalla.
@Injectable({ providedIn: "root" })
export class HeaderContext {
    private readonly current = signal<HeaderContextValue | null>(null);

    readonly value = this.current.asReadonly();

    connect(value: HeaderContextValue): () => void {
        this.current.set(value);
        return () => {
            if (this.current() === value) {
                this.current.set(null);
            }
        };
    }
}
