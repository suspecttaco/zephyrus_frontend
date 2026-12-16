import { DOCUMENT, Injectable, effect, inject, signal, untracked } from "@angular/core";
import { ApiClient } from "@app/core/api";
import { AuthService } from "@app/core/auth";
import { firstValueFrom, Subject } from "rxjs";

export type UnreadStatus = "idle" | "loading" | "error";
export type UnreadReason = "poll" | "visible" | "push" | "manual" | "resync";

export interface UnreadRefreshOptions {
    // Sin `quiet` el estado y el error del servicio informan de la petición; con él un fallo no se nota.
    quiet?: boolean;
    reason?: UnreadReason;
}

export interface UnreadRefreshed {
    count: number;
    previous: number | null;
    reason: UnreadReason;
}

export const UNREAD_POLL_MS = 60_000;

@Injectable({ providedIn: "root" })
export class UnreadCountService {
    private readonly api = inject(ApiClient);
    private readonly auth = inject(AuthService);
    private readonly document = inject(DOCUMENT);
    private readonly refreshed = new Subject<UnreadRefreshed>();
    private requests = 0;
    private userId: string | null = null;
    private polling = false;
    private pollTimer: ReturnType<typeof setTimeout> | null = null;
    private lastResponseAt = 0;

    readonly count = signal<number | null>(null);
    readonly status = signal<UnreadStatus>("idle");
    readonly error = signal<unknown>(null);
    readonly refreshed$ = this.refreshed.asObservable();

    constructor() {
        this.userId = this.auth.user()?.id ?? null;
        effect(() => {
            const id = this.auth.user()?.id ?? null;
            untracked(() => {
                if (id !== this.userId) {
                    this.userId = id;
                    this.reset();
                    if (id === null) {
                        this.stopPolling();
                    }
                }
            });
        });
    }

    async refresh(options: UnreadRefreshOptions = {}): Promise<void> {
        const request = ++this.requests;
        const quiet = options.quiet === true;
        if (!quiet) {
            this.status.set("loading");
        }
        try {
            const { unreadCount } = await firstValueFrom(this.api.get("/notificaciones/unread-count"));
            if (request === this.requests) {
                const previous = this.count();
                this.count.set(unreadCount);
                this.lastResponseAt = Date.now();
                if (!quiet) {
                    this.error.set(null);
                    this.status.set("idle");
                } else if (this.status() === "error") {
                    this.error.set(null);
                    this.status.set("idle");
                }
                this.refreshed.next({ count: unreadCount, previous, reason: options.reason ?? "manual" });
            }
        } catch (error) {
            if (request === this.requests && !quiet) {
                this.error.set(error);
                this.status.set("error");
            }
        }
    }

    // Un aviso leído o uno que se revierte mueve el contador al instante; la siguiente respuesta del servidor manda.
    adjust(delta: number): void {
        this.count.update((current) => (current === null ? current : Math.max(0, current + delta)));
    }

    reset(): void {
        this.requests++;
        this.count.set(null);
        this.status.set("idle");
        this.error.set(null);
        this.lastResponseAt = 0;
    }

    startPolling(): void {
        if (this.polling) {
            return;
        }
        this.polling = true;
        this.document.addEventListener("visibilitychange", this.onVisibility);
        this.schedule();
    }

    stopPolling(): void {
        if (!this.polling) {
            return;
        }
        this.polling = false;
        this.document.removeEventListener("visibilitychange", this.onVisibility);
        if (this.pollTimer !== null) {
            clearTimeout(this.pollTimer);
            this.pollTimer = null;
        }
    }

    private readonly onVisibility = (): void => {
        if (this.document.visibilityState !== "hidden" && Date.now() - this.lastResponseAt >= UNREAD_POLL_MS) {
            void this.refresh({ quiet: true, reason: "visible" });
        }
    };

    private schedule(): void {
        this.pollTimer = setTimeout(() => {
            if (this.document.visibilityState !== "hidden") {
                void this.refresh({ quiet: true, reason: "poll" });
            }
            if (this.polling) {
                this.schedule();
            }
        }, UNREAD_POLL_MS);
    }
}
