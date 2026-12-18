import { DOCUMENT, DestroyRef, Injectable, InjectionToken, inject } from "@angular/core";
import { IDLE_MS, PING_STORAGE } from "./connection-model";
import { ConnectionMonitor } from "./connection-monitor.service";

export const PING_STORE = new InjectionToken<Storage | null>("PING_STORE", {
    factory: () => {
        try {
            return localStorage;
        } catch {
            return null;
        }
    },
});

const DOCUMENT_EVENTS = ["pointerdown", "keydown", "visibilitychange"] as const;

@Injectable({ providedIn: "root" })
export class IdlePing {
    private readonly monitor = inject(ConnectionMonitor);
    private readonly document = inject(DOCUMENT);
    private readonly store = inject(PING_STORE);
    private lastInteraction = Date.now();
    private lastPing = 0;

    constructor() {
        const win = this.document.defaultView;
        const options = { passive: true } as const;
        for (const name of DOCUMENT_EVENTS) {
            this.document.addEventListener(name, this.onEvent, options);
        }
        win?.addEventListener("focus", this.onEvent, options);
        inject(DestroyRef).onDestroy(() => {
            for (const name of DOCUMENT_EVENTS) {
                this.document.removeEventListener(name, this.onEvent);
            }
            win?.removeEventListener("focus", this.onEvent);
        });
    }

    private readonly onEvent = (event: Event): void => {
        if (event.type === "visibilitychange" && this.document.visibilityState !== "visible") {
            return;
        }
        const now = Date.now();
        const lastActivity = Math.max(this.lastInteraction, this.monitor.lastAliveAt);
        if (now - lastActivity >= IDLE_MS && now - this.readLastPing() >= IDLE_MS) {
            this.writeLastPing(now);
            this.monitor.ping();
        }
        this.lastInteraction = now;
    };

    private readLastPing(): number {
        try {
            const stored = Number(this.store?.getItem(PING_STORAGE) ?? 0);
            return Math.max(this.lastPing, Number.isFinite(stored) ? stored : 0);
        } catch {
            return this.lastPing;
        }
    }

    private writeLastPing(now: number): void {
        this.lastPing = now;
        try {
            this.store?.setItem(PING_STORAGE, String(now));
        } catch {
            return;
        }
    }
}
