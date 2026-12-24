import { Injectable, inject } from "@angular/core";
import { ApiClient, ApiError, toApiError, type components } from "@app/core/api";
import { ServerWake } from "@app/core/connection";
import { firstValueFrom, timeout, TimeoutError } from "rxjs";

export type RenewOutcome =
    | { kind: "renewed"; session: components["schemas"]["AuthSession"] }
    | { kind: "ended"; reason: "denied" | "unavailable" }
    | { kind: "failed"; error: ApiError };

const REFRESH_TIMEOUT_MS = 70_000;
const CONFLICT_RETRY_MS: readonly number[] = [500, 1000];
const DEFAULT_RETRY_AFTER_S = 60;
const LOCK_NAME = "zx-auth-refresh";
const JITTER = 0.2;

@Injectable({ providedIn: "root" })
export class TokenRenewer {
    private readonly api = inject(ApiClient);
    private readonly wake = inject(ServerWake);
    private blocked: { until: number; error: ApiError } | null = null;

    async request(stillWanted: () => boolean = () => true): Promise<RenewOutcome> {
        if (this.blocked) {
            if (this.blocked.until > Date.now()) {
                return { kind: "failed", error: this.blocked.error };
            }
            this.blocked = null;
        }
        // Sin await si ya está despierto: la petición sale en la misma pasada.
        if (!this.wake.isWarm() && !((await this.wake.ensureAwake()) && stillWanted())) {
            return { kind: "failed", error: offline() };
        }
        return this.exclusive(() => this.attempt());
    }

    // Candado común a las pestañas: nada que rote la cookie de renovación puede correr a la vez.
    async exclusive<T>(run: () => Promise<T>): Promise<T> {
        const locks = lockManager();
        const task = { started: false };
        if (locks) {
            try {
                return await locks.request(LOCK_NAME, () => {
                    task.started = true;
                    return run();
                });
            } catch (error) {
                // Si el bloqueo no pudo concederse (contexto restringido) se sigue sin él; el 409 es la red de seguridad.
                if (task.started) {
                    throw error;
                }
            }
        }
        return run();
    }

    async revoke(stillWanted: () => boolean = () => true): Promise<boolean> {
        // Tras esperar al servidor puede haber una sesión nueva: su cookie no se revoca.
        if (!this.wake.isWarm() && !((await this.wake.ensureAwake()) && stillWanted())) {
            return false;
        }
        try {
            await firstValueFrom(
                this.api.post("/auth/refresh-token/revoke", { body: {} }).pipe(timeout(REFRESH_TIMEOUT_MS)),
            );
            return true;
        } catch {
            return false;
        }
    }

    private async attempt(): Promise<RenewOutcome> {
        for (let index = 0; ; index++) {
            try {
                const session = await firstValueFrom(
                    this.api.post("/auth/refresh-token", { body: {} }).pipe(timeout(REFRESH_TIMEOUT_MS)),
                );
                this.blocked = null;
                return { kind: "renewed", session };
            } catch (caught) {
                const error = caught instanceof TimeoutError ? offline() : toApiError(caught);
                if (error.status === 409 && index < CONFLICT_RETRY_MS.length) {
                    await sleep((CONFLICT_RETRY_MS[index] ?? 0) * (1 + (Math.random() * 2 - 1) * JITTER));
                    continue;
                }
                return this.classify(error);
            }
        }
    }

    private classify(error: ApiError): RenewOutcome {
        if (error.status === 401) {
            return { kind: "ended", reason: "denied" };
        }
        if (error.status === 400 || error.status === 415) {
            return { kind: "ended", reason: "unavailable" };
        }
        if (error.status === 429) {
            this.blocked = { until: Date.now() + (error.retryAfterSeconds ?? DEFAULT_RETRY_AFTER_S) * 1000, error };
        }
        return { kind: "failed", error };
    }
}

function offline(): ApiError {
    return new ApiError(0, "network_error", "Network error");
}

function lockManager(): LockManager | undefined {
    return typeof navigator === "undefined" ? undefined : (navigator as { locks?: LockManager }).locks;
}

function sleep(ms: number): Promise<void> {
    return new Promise((resolve) => {
        setTimeout(resolve, ms);
    });
}
