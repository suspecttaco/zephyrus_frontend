import { HttpClient, HttpContext } from "@angular/common/http";
import { Injectable, inject } from "@angular/core";
import { API_BASE_URL } from "@app/core/api";
import { firstValueFrom, timeout } from "rxjs";
import { WAKE_ATTEMPT_MS, WAKE_PAUSE_MS, WAKE_TIMEOUT_MS, WARM_MS, parseHealth } from "./connection-model";
import { ConnectionMonitor } from "./connection-monitor.service";
import { CONNECTION_PROBE } from "./connection.interceptor";

// Renovar el token lo rota: si el servidor está dormido la respuesta se pierde y el siguiente intento cuenta como reuso.
// Por eso se despierta antes con /health, que no tiene efectos.
@Injectable({ providedIn: "root" })
export class ServerWake {
    private readonly http = inject(HttpClient);
    private readonly monitor = inject(ConnectionMonitor);
    private readonly healthUrl = `${inject(API_BASE_URL)}/health`;
    private inflight: Promise<boolean> | null = null;

    isWarm(): boolean {
        return Date.now() - this.monitor.lastAliveAt < WARM_MS;
    }

    ensureAwake(): Promise<boolean> {
        if (this.isWarm()) {
            return Promise.resolve(true);
        }
        this.inflight ??= this.wake().finally(() => {
            this.inflight = null;
        });
        return this.inflight;
    }

    private async wake(): Promise<boolean> {
        const deadline = Date.now() + WAKE_TIMEOUT_MS;
        for (;;) {
            if (await this.probe(Math.min(WAKE_ATTEMPT_MS, deadline - Date.now()))) {
                this.monitor.report({ kind: "alive" });
                return true;
            }
            if (Date.now() + WAKE_PAUSE_MS >= deadline) {
                return false;
            }
            await new Promise<void>((resolve) => {
                setTimeout(resolve, WAKE_PAUSE_MS);
            });
        }
    }

    private async probe(limitMs: number): Promise<boolean> {
        const context = new HttpContext().set(CONNECTION_PROBE, true);
        try {
            const body = await firstValueFrom(
                this.http.get<unknown>(this.healthUrl, { context }).pipe(timeout({ first: limitMs })),
            );
            return parseHealth(body) !== null;
        } catch {
            return false;
        }
    }
}
