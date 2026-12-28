import { DestroyRef, Injectable, computed, inject, signal } from "@angular/core";
import { ApiError } from "@app/core/api";
import { FeedbackApi } from "@app/core/feedback";
import type { Subscription } from "rxjs";
import { AdminAccess } from "../admin-access.service";

@Injectable()
export class FeedbackCount {
    private readonly api = inject(FeedbackApi);
    private readonly access = inject(AdminAccess);
    private readonly total = signal<number | null>(null);
    private pending: Subscription | null = null;

    readonly badge = computed(() => {
        const count = this.total();
        return count === null || count < 1 ? null : count >= 100 ? "99+" : String(count);
    });

    constructor() {
        inject(DestroyRef).onDestroy(() => {
            this.pending?.unsubscribe();
        });
    }

    // El fallo es silencioso: el contador es un aviso y la lista tiene sus propios errores.
    refresh(): void {
        this.pending?.unsubscribe();
        this.pending = this.api.countNew().subscribe({
            next: (total) => {
                this.total.set(total);
            },
            error: (error: unknown) => {
                this.total.set(null);
                if (error instanceof ApiError && error.status === 403) {
                    void this.access.handleForbidden();
                }
            },
        });
    }
}
