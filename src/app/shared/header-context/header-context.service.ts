import { Injectable, signal } from "@angular/core";

export interface HeaderContextValue {
    title: string;
    backLabel: string;
    backLink: string;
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
