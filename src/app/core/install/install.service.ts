import { Injectable, computed, inject, signal } from "@angular/core";
import { BROWSER_WINDOW } from "./browser-window";

export type InstallMode = "native" | "ios" | "none";

interface InstallPromptEvent extends Event {
    prompt(): Promise<unknown>;
}

function isStandalone(view: Window): boolean {
    const legacy = (view.navigator as Navigator & { standalone?: boolean }).standalone === true;
    return legacy || (typeof view.matchMedia === "function" && view.matchMedia("(display-mode: standalone)").matches);
}

// El iPad se presenta como Macintosh; solo la pantalla táctil lo distingue de un Mac.
function isIos(view: Window): boolean {
    const { userAgent, maxTouchPoints } = view.navigator;
    return /iPhone|iPad/.test(userAgent) || (userAgent.includes("Macintosh") && maxTouchPoints > 1);
}

@Injectable({ providedIn: "root" })
export class InstallService {
    private readonly view = inject(BROWSER_WINDOW);
    private readonly pending = signal<InstallPromptEvent | null>(null);
    private readonly standalone = this.view !== null && isStandalone(this.view);
    private readonly ios = this.view !== null && isIos(this.view);

    readonly mode = computed<InstallMode>(() => {
        if (this.standalone) {
            return "none";
        }
        if (this.pending()) {
            return "native";
        }
        return this.ios ? "ios" : "none";
    });

    constructor() {
        this.view?.addEventListener("beforeinstallprompt", (event) => {
            event.preventDefault();
            this.pending.set(event as InstallPromptEvent);
        });
        this.view?.addEventListener("appinstalled", () => {
            this.pending.set(null);
        });
    }

    async install(): Promise<void> {
        const event = this.pending();
        if (!event) {
            return;
        }
        // Cada evento sirve para un solo diálogo: aceptado o no, la entrada vuelve solo con un evento nuevo.
        this.pending.set(null);
        try {
            await event.prompt();
        } catch {
            return;
        }
    }
}
