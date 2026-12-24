import { HttpClient, HttpContext } from "@angular/common/http";
import { DOCUMENT, Injectable, computed, inject, signal, type OnDestroy } from "@angular/core";
import { API_BASE_URL, ApiError } from "@app/core/api";
import { catchError, map, of, timeout, type Subscription } from "rxjs";
import {
    MAX_ATTEMPTS,
    PROBE_TIMEOUT_MS,
    RECOVERED_MS,
    SLOW_MS,
    WAKE_TIMEOUT_MS,
    WARM_MS,
    backoffDelay,
    parseHealth,
    rateLimitDelayMs,
    type ConnectionOutcome,
} from "./connection-model";
import { CONNECTION_PROBE } from "./connection.interceptor";

export type ConnectionPhase = "ok" | "reconnecting" | "database-down" | "gave-up" | "recovered";

type ProbeResult =
    | { kind: "ok" }
    | { kind: "database-down" }
    | { kind: "rate-limited"; retryAfterSeconds: number | null }
    | { kind: "fail" };

const POLLING: readonly ConnectionPhase[] = ["reconnecting", "database-down"];

@Injectable({ providedIn: "root" })
export class ConnectionMonitor implements OnDestroy {
    private readonly http = inject(HttpClient);
    private readonly document = inject(DOCUMENT);
    private readonly healthUrl = `${inject(API_BASE_URL)}/health`;
    private readonly state = signal<ConnectionPhase>("ok");
    private readonly wakingState = signal(false);
    private readonly slowCount = signal(0);
    private timer: ReturnType<typeof setTimeout> | null = null;
    private recoveredTimer: ReturnType<typeof setTimeout> | null = null;
    private inflight: Subscription | null = null;
    private watchingVisibility = false;
    private attempts = 0;
    private step = 0;

    readonly phase = this.state.asReadonly();
    readonly waking = this.wakingState.asReadonly();
    readonly slow = computed(() => this.slowCount() > 0);
    lastAliveAt = 0;

    report(outcome: ConnectionOutcome): void {
        if (outcome.kind === "alive") {
            this.lastAliveAt = Date.now();
            if (this.state() === "reconnecting" || this.state() === "gave-up") {
                this.enterRecovered();
            }
            return;
        }
        if (outcome.kind === "alive-error") {
            if (this.state() === "ok") {
                this.ping();
            }
            return;
        }
        const phase = this.state();
        if (phase === "ok" || phase === "recovered") {
            this.clearRecovered();
            this.state.set("reconnecting");
            this.startPolling();
        }
    }

    // Devuelve la función que hay que llamar al terminar la petición, responda o no.
    watchSlow(): () => void {
        if (Date.now() - this.lastAliveAt < WARM_MS) {
            return () => undefined;
        }
        let counted = false;
        const timer = setTimeout(() => {
            counted = true;
            this.slowCount.update((count) => count + 1);
        }, SLOW_MS);
        return () => {
            clearTimeout(timer);
            if (counted) {
                counted = false;
                this.slowCount.update((count) => count - 1);
            }
        };
    }

    ping(): void {
        if (this.inflight || this.wakingState()) {
            return;
        }
        this.runProbe(PROBE_TIMEOUT_MS, (result) => {
            this.onResult(result);
        });
    }

    manualRetry(): void {
        const phase = this.state();
        if (this.wakingState() || !(phase === "reconnecting" || phase === "database-down" || phase === "gave-up")) {
            return;
        }
        this.cancelWork();
        this.wakingState.set(true);
        this.runProbe(WAKE_TIMEOUT_MS, (result) => {
            this.wakingState.set(false);
            if (result.kind === "ok" || (result.kind === "rate-limited" && phase !== "database-down")) {
                this.lastAliveAt = Date.now();
                this.state.set("ok");
                this.reloadView();
                return;
            }
            if (phase === "gave-up") {
                this.state.set("reconnecting");
            }
            this.onResult(result, true);
        });
    }

    reloadView(): void {
        this.document.defaultView?.location.reload();
    }

    dismissRecovered(): void {
        if (this.state() === "recovered") {
            this.clearRecovered();
            this.state.set("ok");
        }
    }

    ngOnDestroy(): void {
        this.cancelWork();
        this.clearRecovered();
    }

    private onResult(result: ProbeResult, afterManual = false): void {
        const phase = this.state();
        if (result.kind !== "fail") {
            this.lastAliveAt = Date.now();
        }
        if (result.kind === "database-down") {
            if (phase !== "database-down") {
                this.clearRecovered();
                this.state.set("database-down");
                this.startPolling();
            } else if (afterManual) {
                this.startPolling();
            } else {
                this.nextAttempt();
            }
            return;
        }
        if (result.kind === "ok") {
            if (phase === "reconnecting" || phase === "database-down" || phase === "gave-up") {
                this.enterRecovered();
            }
            return;
        }
        if (result.kind === "rate-limited") {
            if (phase === "database-down") {
                this.scheduleAfter(rateLimitDelayMs(result.retryAfterSeconds));
            } else if (phase === "reconnecting" || phase === "gave-up") {
                this.enterRecovered();
            }
            return;
        }
        if (phase === "ok" || phase === "recovered") {
            this.report({ kind: "unreachable" });
            return;
        }
        if (afterManual) {
            this.startPolling();
            return;
        }
        this.nextAttempt();
    }

    private nextAttempt(): void {
        if (!POLLING.includes(this.state())) {
            return;
        }
        this.attempts += 1;
        this.step += 1;
        if (this.attempts >= MAX_ATTEMPTS) {
            this.cancelWork();
            this.state.set("gave-up");
            return;
        }
        this.scheduleNext();
    }

    private startPolling(): void {
        this.cancelWork();
        this.attempts = 0;
        this.step = 0;
        this.scheduleNext();
    }

    private scheduleNext(): void {
        this.scheduleAfter(backoffDelay(Math.max(this.step, 0), Math.random()));
    }

    private scheduleAfter(delayMs: number): void {
        this.clearTimer();
        this.watchVisibility();
        if (this.document.visibilityState === "hidden") {
            return;
        }
        this.timer = setTimeout(() => {
            this.timer = null;
            this.attempt();
        }, delayMs);
    }

    private attempt(): void {
        if (!POLLING.includes(this.state()) || this.inflight || this.wakingState()) {
            return;
        }
        this.runProbe(PROBE_TIMEOUT_MS, (result) => {
            this.onResult(result);
        });
    }

    private runProbe(timeoutMs: number, done: (result: ProbeResult) => void): void {
        const context = new HttpContext().set(CONNECTION_PROBE, true);
        const subscription = this.http.get<unknown>(this.healthUrl, { context }).pipe(
            timeout({ first: timeoutMs }),
            map((body): ProbeResult => {
                const health = parseHealth(body);
                if (!health) {
                    return { kind: "fail" };
                }
                return health.database === "down" ? { kind: "database-down" } : { kind: "ok" };
            }),
            catchError((error: unknown) =>
                of<ProbeResult>(
                    error instanceof ApiError && error.status === 429
                        ? { kind: "rate-limited", retryAfterSeconds: error.retryAfterSeconds }
                        : { kind: "fail" },
                ),
            ),
        );
        // Un probe síncrono (pruebas con of()) termina antes de asignar: se guarda solo si sigue vivo.
        const probe = { finished: false };
        const live = subscription.subscribe((result) => {
            probe.finished = true;
            this.inflight = null;
            done(result);
        });
        if (!probe.finished) {
            this.inflight = live;
        }
    }

    private enterRecovered(): void {
        this.cancelWork();
        this.clearRecovered();
        this.state.set("recovered");
        this.recoveredTimer = setTimeout(() => {
            this.recoveredTimer = null;
            this.state.set("ok");
        }, RECOVERED_MS);
    }

    private watchVisibility(): void {
        if (!this.watchingVisibility) {
            this.watchingVisibility = true;
            this.document.addEventListener("visibilitychange", this.onVisibility);
        }
    }

    private readonly onVisibility = (): void => {
        if (this.document.visibilityState === "hidden") {
            this.clearTimer();
            return;
        }
        if (POLLING.includes(this.state()) && !this.inflight && !this.wakingState()) {
            this.clearTimer();
            // El intento inmediato hace de paso 0: si falla, la espera siguiente vuelve a 2 s.
            this.step = -1;
            this.attempt();
        }
    };

    private cancelWork(): void {
        this.clearTimer();
        this.inflight?.unsubscribe();
        this.inflight = null;
        if (this.watchingVisibility) {
            this.watchingVisibility = false;
            this.document.removeEventListener("visibilitychange", this.onVisibility);
        }
    }

    private clearTimer(): void {
        if (this.timer !== null) {
            clearTimeout(this.timer);
            this.timer = null;
        }
    }

    private clearRecovered(): void {
        if (this.recoveredTimer !== null) {
            clearTimeout(this.recoveredTimer);
            this.recoveredTimer = null;
        }
    }
}
