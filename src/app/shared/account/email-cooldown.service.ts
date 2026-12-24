import { DOCUMENT } from "@angular/common";
import { DestroyRef, Injectable, inject, signal, untracked } from "@angular/core";
import { Countdown } from "../countdown/countdown";

export type CooldownPurpose = "verify" | "reset" | `code-${string}`;
export type CooldownKind = "sent" | "limited";

export const RESEND_SECONDS = 60;
const PREFIX = "zx.email-cooldown";

export class EmailCooldown {
    readonly countdown: Countdown;
    private readonly kindState = signal<CooldownKind | null>(null);
    readonly kind = this.kindState.asReadonly();
    // Solo en memoria: el correo no se guarda en el almacenamiento.
    sentTo: string | null = null;

    constructor(
        private readonly key: string,
        private readonly storage: Storage | null,
        destroyRef: DestroyRef,
    ) {
        this.countdown = new Countdown(destroyRef);
        this.restore();
    }

    active(): boolean {
        return this.countdown.active();
    }

    start(seconds: number, kind: CooldownKind): void {
        this.countdown.start(seconds);
        this.kindState.set(kind);
        try {
            this.storage?.setItem(this.key, JSON.stringify({ until: Date.now() + seconds * 1000, kind }));
        } catch {
            // Sin almacenamiento la espera no sobrevive a una recarga; el servidor sigue limitando.
        }
    }

    clear(): void {
        this.countdown.cancel();
        this.kindState.set(null);
        try {
            this.storage?.removeItem(this.key);
        } catch {
            // Sin almacenamiento no hay nada que borrar.
        }
    }

    private restore(): void {
        try {
            const { until, kind } = JSON.parse(this.storage?.getItem(this.key) ?? "{}") as {
                until?: number;
                kind?: CooldownKind;
            };
            const left = typeof until === "number" ? (until - Date.now()) / 1000 : 0;
            if (left > 0 && (kind === "sent" || kind === "limited")) {
                this.countdown.start(left);
                this.kindState.set(kind);
            }
        } catch {
            // Un valor ilegible se ignora.
        }
    }
}

@Injectable({ providedIn: "root" })
export class EmailCooldowns {
    private readonly destroyRef = inject(DestroyRef);
    private readonly view = inject(DOCUMENT).defaultView;
    private readonly entries = new Map<string, EmailCooldown>();

    get(purpose: CooldownPurpose, userId: string | null): EmailCooldown {
        const key = `${PREFIX}.${purpose}.${userId ?? "anon"}`;
        let entry = this.entries.get(key);
        if (!entry) {
            // Se pide desde `computed`: restaurar la espera escribe señales y debe quedar fuera de su rastreo.
            entry = untracked(() => new EmailCooldown(key, this.view?.sessionStorage ?? null, this.destroyRef));
            this.entries.set(key, entry);
        }
        return entry;
    }
}
