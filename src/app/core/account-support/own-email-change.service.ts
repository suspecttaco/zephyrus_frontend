import { Injectable, computed, effect, inject, signal, untracked } from "@angular/core";
import { toApiError, type ApiError } from "@app/core/api";
import { AuthService } from "@app/core/auth";
import { NOW } from "@app/shared/format/clock";
import { firstValueFrom } from "rxjs";
import { SupportApi } from "./support-api.service";
import type { OwnEmailChange } from "./support-model";

export const NAVIGATION_THROTTLE_MS = 60_000;

export type RefreshReason = "enter" | "return" | "navigate";
export type CancelOutcome = { kind: "cancelled" } | { kind: "gone" } | { kind: "failed"; error: ApiError };

interface Entry {
    readonly userId: string;
    readonly pending: OwnEmailChange;
}

@Injectable({ providedIn: "root" })
export class OwnEmailChangeService {
    private readonly api = inject(SupportApi);
    private readonly auth = inject(AuthService);
    private readonly now = inject(NOW);
    private readonly entry = signal<Entry | null>(null);
    private readAt = 0;
    private attempt = 0;

    readonly pending = computed(() => {
        const entry = this.entry();
        return entry && entry.userId === this.auth.user()?.id ? entry.pending : null;
    });

    constructor() {
        effect(() => {
            if (this.auth.user() === null) {
                untracked(() => {
                    this.forget();
                    this.readAt = 0;
                });
            }
        });
    }

    async refresh(reason: RefreshReason): Promise<void> {
        const userId = this.auth.user()?.id;
        const at = this.now().getTime();
        if (userId === undefined || (reason === "navigate" && at - this.readAt < NAVIGATION_THROTTLE_MS)) {
            return;
        }
        this.readAt = at;
        const attempt = ++this.attempt;
        try {
            const { pending } = await firstValueFrom(this.api.ownEmailChange());
            if (attempt === this.attempt) {
                this.entry.set(pending ? { userId, pending } : null);
            }
        } catch {
            if (attempt === this.attempt) {
                this.entry.set(null);
            }
        }
    }

    async cancel(): Promise<CancelOutcome> {
        try {
            await firstValueFrom(this.api.cancelOwnEmailChange());
        } catch (caught) {
            const error = toApiError(caught);
            if (error.status !== 404) {
                return { kind: "failed", error };
            }
            this.forget();
            return { kind: "gone" };
        }
        this.forget();
        return { kind: "cancelled" };
    }

    // Una lectura en marcha es anterior a lo que se sabe ahora.
    private forget(): void {
        this.attempt++;
        this.entry.set(null);
    }
}
