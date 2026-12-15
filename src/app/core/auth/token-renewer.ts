import { Injectable, inject } from "@angular/core";
import { ApiClient, ApiError, toApiError, type components } from "@app/core/api";
import { firstValueFrom, timeout, TimeoutError } from "rxjs";

export type RenewOutcome =
    | { kind: "renewed"; session: components["schemas"]["AuthSession"] }
    | { kind: "ended"; reason: "denied" | "unavailable" }
    | { kind: "failed"; error: ApiError };

const REFRESH_TIMEOUT_MS = 8000;
const CONFLICT_RETRY_MS: readonly number[] = [500, 1000];
const DEFAULT_RETRY_AFTER_S = 60;
const LOCK_NAME = "zx-auth-refresh";
const JITTER = 0.2;

@Injectable({ providedIn: "root" })
export class TokenRenewer {
    private readonly api = inject(ApiClient);
    private blocked: { until: number; error: ApiError } | null = null;

    async request(): Promise<RenewOutcome> {
        if (this.blocked) {
            if (this.blocked.until > Date.now()) {
                return { kind: "failed", error: this.blocked.error };
            }
            this.blocked = null;
        }
        const locks = lockManager();
        if (!locks) {
            return this.attempt();
        }
        try {
            return await locks.request(LOCK_NAME, () => this.attempt());
        } catch {
            // Si el bloqueo no pudo concederse (contexto restringido) se renueva sin él; el 409 es la red de seguridad.
            return this.attempt();
        }
    }

    async revoke(): Promise<boolean> {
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
                const error =
                    caught instanceof TimeoutError
                        ? new ApiError(0, "network_error", "Network error")
                        : toApiError(caught);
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

function lockManager(): LockManager | undefined {
    return typeof navigator === "undefined" ? undefined : (navigator as { locks?: LockManager }).locks;
}

function sleep(ms: number): Promise<void> {
    return new Promise((resolve) => {
        setTimeout(resolve, ms);
    });
}
