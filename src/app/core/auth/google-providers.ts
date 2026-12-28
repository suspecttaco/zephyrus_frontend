import { HttpClient, HttpContext } from "@angular/common/http";
import { Injectable, inject, signal } from "@angular/core";
import { API_BASE_URL, ApiError, type components } from "@app/core/api";
import { CONNECTION_PROBE } from "@app/core/connection";
import { firstValueFrom } from "rxjs";
import { HINT_STORAGE } from "./session-hint";

export const GOOGLE_AVAILABLE_KEY = "zx.google";

@Injectable({ providedIn: "root" })
export class GoogleProviders {
    private readonly http = inject(HttpClient);
    private readonly url = `${inject(API_BASE_URL)}/auth/providers`;
    private readonly storage = inject(HINT_STORAGE);
    private readonly state = signal(this.remembered());
    private inflight: Promise<void> | null = null;
    private answered = false;

    // Con el servidor dormido manda la última respuesta conocida.
    readonly available = this.state.asReadonly();

    load(): Promise<void> {
        this.inflight ??= this.fetch().finally(() => {
            this.inflight = null;
        });
        return this.inflight;
    }

    // El recuerdo puede estar desfasado: antes de salir de la página hace falta una respuesta de ahora.
    async confirm(): Promise<boolean> {
        if (!this.answered) {
            await this.load();
        }
        return this.state();
    }

    private async fetch(): Promise<void> {
        try {
            // Sin avisos de conexión: si no responde, el acceso por correo sigue igual.
            const context = new HttpContext().set(CONNECTION_PROBE, true);
            const providers = await firstValueFrom(
                this.http.get<components["schemas"]["AuthProviders"]>(this.url, { context }),
            );
            this.remember(providers.google);
        } catch (error) {
            // Un 404 es un servidor sin este acceso; cualquier otro fallo no dice nada.
            if (error instanceof ApiError && error.status === 404) {
                this.remember(false);
            }
        }
    }

    private remembered(): boolean {
        try {
            return this.storage?.getItem(GOOGLE_AVAILABLE_KEY) === "1";
        } catch {
            return false;
        }
    }

    private remember(available: boolean): void {
        this.answered = true;
        this.state.set(available);
        try {
            this.storage?.setItem(GOOGLE_AVAILABLE_KEY, available ? "1" : "0");
        } catch {
            // Sin almacenamiento no hay recuerdo: el botón espera a la respuesta.
        }
    }
}
