import { Injectable, inject, signal } from "@angular/core";
import { ApiClient } from "@app/core/api";
import { firstValueFrom } from "rxjs";

export type UnreadStatus = "idle" | "loading" | "error";

@Injectable()
export class UnreadCountService {
    private readonly api = inject(ApiClient);
    private requests = 0;

    readonly count = signal<number | null>(null);
    readonly status = signal<UnreadStatus>("idle");
    readonly error = signal<unknown>(null);

    async refresh(): Promise<void> {
        const request = ++this.requests;
        this.status.set("loading");
        try {
            const { unreadCount } = await firstValueFrom(this.api.get("/notificaciones/unread-count"));
            if (request === this.requests) {
                this.count.set(unreadCount);
                this.error.set(null);
                this.status.set("idle");
            }
        } catch (error) {
            if (request === this.requests) {
                this.error.set(error);
                this.status.set("error");
            }
        }
    }
}
