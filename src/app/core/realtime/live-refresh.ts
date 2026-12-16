import { DestroyRef, DOCUMENT, inject } from "@angular/core";
import { RealtimeClient } from "./realtime-client.service";
import { isBalanceSignal, isInstallmentMessage, type RealtimeMessage } from "./realtime-model";

export const LIVE_ANY = "any";
export const LIVE_COALESCE_MS = 500;

export type LiveKind = "balance" | "installment";

export interface LiveRefreshOptions {
    kinds: readonly LiveKind[];
    // Hogar activo, `LIVE_ANY` para pantallas que abarcan todos los hogares o null mientras no hay uno.
    scope: () => string | null;
    reload: () => void;
}

function matches(message: RealtimeMessage, options: LiveRefreshOptions): boolean {
    if (options.kinds.includes("installment") && isInstallmentMessage(message)) {
        return true;
    }
    if (options.kinds.includes("balance") && isBalanceSignal(message)) {
        const scope = options.scope();
        return scope === LIVE_ANY || (scope !== null && message.groupId === scope);
    }
    return false;
}

// Debe llamarse en contexto de inyección: la recarga vive y muere con la pantalla o el estado que la pide.
export function liveRefresh(options: LiveRefreshOptions): void {
    const client = inject(RealtimeClient);
    const document = inject(DOCUMENT);
    let dirty = false;
    let timer: ReturnType<typeof setTimeout> | null = null;

    const flush = () => {
        timer = null;
        if (!dirty || document.visibilityState === "hidden") {
            return;
        }
        dirty = false;
        if (options.scope() !== null) {
            options.reload();
        }
    };
    const mark = () => {
        dirty = true;
        if (timer === null && document.visibilityState !== "hidden") {
            timer = setTimeout(flush, LIVE_COALESCE_MS);
        }
    };
    const onVisible = () => {
        if (dirty && document.visibilityState !== "hidden" && timer === null) {
            timer = setTimeout(flush, LIVE_COALESCE_MS);
        }
    };

    const messages = client.messages$.subscribe((message) => {
        if (matches(message, options)) {
            mark();
        }
    });
    const resynced = client.resynced$.subscribe(mark);
    document.addEventListener("visibilitychange", onVisible);
    inject(DestroyRef).onDestroy(() => {
        messages.unsubscribe();
        resynced.unsubscribe();
        document.removeEventListener("visibilitychange", onVisible);
        if (timer !== null) {
            clearTimeout(timer);
        }
    });
}
