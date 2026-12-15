import { DOCUMENT } from "@angular/common";
import { Injectable, InjectionToken, inject } from "@angular/core";

export type SessionMode = "remember" | "browser";

export const HINT_KEY = "zx.refresh-hint";
export const LIVE_COOKIE = "zx_live";

export const HINT_STORAGE = new InjectionToken<Storage | null>("HINT_STORAGE", {
    factory: () => {
        try {
            return localStorage;
        } catch {
            return null;
        }
    },
});

function isMode(value: unknown): value is SessionMode {
    return value === "remember" || value === "browser";
}

@Injectable({ providedIn: "root" })
export class SessionHint {
    private readonly storage = inject(HINT_STORAGE);
    private readonly document = inject(DOCUMENT);
    private memory: SessionMode | null = null;

    read(): SessionMode | null {
        let raw: string | null;
        try {
            if (!this.storage) {
                return this.memory;
            }
            raw = this.storage.getItem(HINT_KEY);
        } catch {
            return this.memory;
        }
        if (raw === null) {
            return null;
        }
        if (isMode(raw)) {
            return raw;
        }
        this.clear();
        return null;
    }

    write(mode: SessionMode): void {
        this.memory = mode;
        try {
            this.storage?.setItem(HINT_KEY, mode);
        } catch {
            // Sin almacenamiento el marcador vive solo en memoria.
        }
        if (mode === "browser") {
            this.markBrowserAlive();
        }
    }

    clear(): void {
        this.memory = null;
        try {
            this.storage?.removeItem(HINT_KEY);
        } catch {
            // La copia en memoria ya se descartó.
        }
        this.setCookie(`${LIVE_COOKIE}=; Path=/; Max-Age=0; SameSite=Strict`);
    }

    browserAlive(): boolean {
        try {
            return this.document.cookie.split(";").some((part) => part.trim() === `${LIVE_COOKIE}=1`);
        } catch {
            return false;
        }
    }

    markBrowserAlive(): void {
        const secure = this.document.location.protocol === "https:" ? "; Secure" : "";
        this.setCookie(`${LIVE_COOKIE}=1; Path=/; SameSite=Strict${secure}`);
    }

    private setCookie(value: string): void {
        try {
            this.document.cookie = value;
        } catch {
            // Sin cookies el marcador de navegador no existe; el arranque lo tratará como reinicio.
        }
    }
}
