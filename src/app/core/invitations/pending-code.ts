import { Injectable, inject } from "@angular/core";
import { STORAGE } from "../auth/session-store";

export const INVITATION_STORAGE_KEY = "zx.invitation";
const TTL_MS = 3_600_000;

interface Saved {
    code: string;
    savedAt: number;
}

function parse(raw: string): Saved | null {
    try {
        const value = JSON.parse(raw) as Partial<Saved> | null;
        return typeof value?.code === "string" && typeof value.savedAt === "number"
            ? { code: value.code, savedAt: value.savedAt }
            : null;
    } catch {
        return null;
    }
}

// Solo en esta pestaña: sobrevive al registro y a la ida a Google, y no queda para otra persona.
@Injectable({ providedIn: "root" })
export class PendingCode {
    private readonly storage = inject(STORAGE);
    private memory: Saved | null = null;
    private unsaved = false;

    save(code: string): void {
        this.memory = { code, savedAt: Date.now() };
        try {
            this.storage?.setItem(INVITATION_STORAGE_KEY, JSON.stringify(this.memory));
            this.unsaved = this.storage === null;
        } catch {
            this.unsaved = true;
        }
    }

    read(): string | null {
        const saved = this.stored();
        if (saved === null) {
            return null;
        }
        if (Date.now() - saved.savedAt >= TTL_MS) {
            this.clear();
            return null;
        }
        return saved.code;
    }

    clear(): void {
        this.memory = null;
        this.unsaved = false;
        try {
            this.storage?.removeItem(INVITATION_STORAGE_KEY);
        } catch {
            // La copia en memoria ya se descartó.
        }
    }

    private stored(): Saved | null {
        if (this.unsaved) {
            return this.memory;
        }
        try {
            const raw = this.storage?.getItem(INVITATION_STORAGE_KEY);
            return raw === undefined ? this.memory : raw === null ? null : parse(raw);
        } catch {
            return this.memory;
        }
    }
}
