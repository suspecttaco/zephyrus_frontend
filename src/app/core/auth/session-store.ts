import { Injectable, InjectionToken, inject } from "@angular/core";

export interface StoredSession {
    accessToken: string;
    expiresAt: number;
}

export const SESSION_STORAGE_KEY = "zx.session";
const MAX_TOKEN_LENGTH = 2048;
const TOKEN_PATTERN = /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/;

export const STORAGE = new InjectionToken<Storage | null>("STORAGE", {
    factory: () => {
        try {
            return sessionStorage;
        } catch {
            return null;
        }
    },
});

export function isValidAccessToken(value: unknown): value is string {
    return typeof value === "string" && value.length <= MAX_TOKEN_LENGTH && TOKEN_PATTERN.test(value);
}

function parse(raw: string): StoredSession | null {
    try {
        const value: unknown = JSON.parse(raw);
        if (typeof value !== "object" || value === null) {
            return null;
        }
        const { accessToken, expiresAt } = value as { accessToken?: unknown; expiresAt?: unknown };
        if (!isValidAccessToken(accessToken) || typeof expiresAt !== "number" || !Number.isFinite(expiresAt)) {
            return null;
        }
        return { accessToken, expiresAt };
    } catch {
        return null;
    }
}

@Injectable({ providedIn: "root" })
export class SessionStore {
    private readonly storage = inject(STORAGE);
    private memory: StoredSession | null = null;

    read(): StoredSession | null {
        let raw: string | null;
        try {
            if (!this.storage) {
                return this.memory;
            }
            raw = this.storage.getItem(SESSION_STORAGE_KEY);
        } catch {
            return this.memory;
        }
        if (raw === null) {
            return null;
        }
        const session = parse(raw);
        if (!session) {
            this.clear();
        }
        return session;
    }

    write(session: StoredSession): void {
        this.memory = session;
        try {
            this.storage?.setItem(SESSION_STORAGE_KEY, JSON.stringify(session));
        } catch {
            // Sin almacenamiento (modo privado o cuota llena) la sesión vive solo en memoria.
        }
    }

    clear(): void {
        this.memory = null;
        try {
            this.storage?.removeItem(SESSION_STORAGE_KEY);
        } catch {
            // La copia en memoria ya se descartó; no hay nada más que limpiar.
        }
    }
}
