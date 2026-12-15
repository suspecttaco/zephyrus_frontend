import { Injectable, type OnDestroy } from "@angular/core";

const CHANNEL_NAME = "zx-auth";

@Injectable({ providedIn: "root" })
export class AuthChannel implements OnDestroy {
    private readonly channel: BroadcastChannel | null = open();
    private readonly handlers = new Set<() => void>();

    constructor() {
        this.channel?.addEventListener("message", (event: MessageEvent<unknown>) => {
            if (isLogout(event.data)) {
                for (const handler of [...this.handlers]) {
                    handler();
                }
            }
        });
    }

    postLogout(): void {
        try {
            this.channel?.postMessage({ type: "logout" });
        } catch {
            // El cierre en otras pestañas caerá en su siguiente renovación.
        }
    }

    onLogout(handler: () => void): () => void {
        this.handlers.add(handler);
        return () => {
            this.handlers.delete(handler);
        };
    }

    ngOnDestroy(): void {
        this.handlers.clear();
        this.channel?.close();
    }
}

function open(): BroadcastChannel | null {
    try {
        return typeof BroadcastChannel === "undefined" ? null : new BroadcastChannel(CHANNEL_NAME);
    } catch {
        return null;
    }
}

function isLogout(data: unknown): boolean {
    return (
        typeof data === "object" &&
        data !== null &&
        Object.keys(data).length === 1 &&
        (data as { type?: unknown }).type === "logout"
    );
}
