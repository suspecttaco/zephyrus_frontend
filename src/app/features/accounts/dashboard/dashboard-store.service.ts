import type { OnDestroy } from "@angular/core";
import { Injectable, inject, signal } from "@angular/core";
import type { Subscription } from "rxjs";
import { DashboardApi } from "./dashboard-api.service";
import { DEFAULT_DAYS, type DashboardSummary, type WindowDays } from "./dashboard-model";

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

    load(days: WindowDays): void {
        this.subscription?.unsubscribe();
        const current = ++this.generation;
        this.days.set(days);
        this.error.set(null);
        this.refreshError.set(null);
        this.status.set(this.summary() === null ? "loading" : "refreshing");
        this.subscription = this.api.get(days).subscribe({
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

    ngOnDestroy(): void {
        this.generation++;
        this.subscription?.unsubscribe();
    }
}
