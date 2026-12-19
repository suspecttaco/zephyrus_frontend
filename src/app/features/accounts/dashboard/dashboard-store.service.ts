import type { OnDestroy } from "@angular/core";
import { Injectable, inject, signal } from "@angular/core";
import type { Subscription } from "rxjs";
import { LIVE_ANY, liveRefresh } from "@app/core/realtime";
import { DashboardApi } from "./dashboard-api.service";
import { DEFAULT_DAYS, type DashboardSummary, type WindowDays } from "./dashboard-model";
import { requestDays } from "./owes-month";

export type DashboardStatus = "loading" | "ready" | "refreshing" | "error";

@Injectable()
export class DashboardStore implements OnDestroy {
    private readonly api = inject(DashboardApi);
    private subscription: Subscription | null = null;
    private generation = 0;

    readonly status = signal<DashboardStatus>("loading");
    readonly summary = signal<DashboardSummary | null>(null);
    readonly error = signal<unknown>(null);
    readonly refreshError = signal<unknown>(null);
    readonly days = signal<WindowDays>(DEFAULT_DAYS);

    constructor() {
        liveRefresh({
            kinds: ["balance", "installment"],
            scope: () => LIVE_ANY,
            reload: () => {
                this.reloadQuietly();
            },
        });
    }

    load(days: WindowDays): void {
        this.subscription?.unsubscribe();
        const current = ++this.generation;
        this.days.set(days);
        this.error.set(null);
        this.refreshError.set(null);
        this.status.set(this.summary() === null ? "loading" : "refreshing");
        this.subscription = this.api.get(requestDays(days)).subscribe({
            next: (summary) => {
                if (current !== this.generation) {
                    return;
                }
                this.summary.set(summary);
                this.status.set("ready");
            },
            error: (error: unknown) => {
                if (current !== this.generation) {
                    return;
                }
                if (this.summary() === null) {
                    this.error.set(error);
                    this.status.set("error");
                } else {
                    this.refreshError.set(error);
                    this.status.set("ready");
                }
            },
        });
    }

    // Recarga en vivo: no cambia el estado ni muestra error; si falla, el resumen visible se queda como estaba.
    private reloadQuietly(): void {
        if (this.status() !== "ready" || this.summary() === null) {
            return;
        }
        this.subscription?.unsubscribe();
        const current = ++this.generation;
        this.subscription = this.api.get(requestDays(this.days())).subscribe({
            next: (summary) => {
                if (current === this.generation) {
                    this.summary.set(summary);
                }
            },
            error: () => undefined,
        });
    }

    ngOnDestroy(): void {
        this.generation++;
        this.subscription?.unsubscribe();
    }
}
