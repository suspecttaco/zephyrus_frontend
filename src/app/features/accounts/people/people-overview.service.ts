import { Injectable, effect, inject, signal, untracked } from "@angular/core";
import { AuthService } from "@app/core/auth";
import { LIVE_ANY, liveRefresh } from "@app/core/realtime";
import { Block, onModalOutcome } from "@app/shared";
import { PeopleApi } from "./people-api.service";
import type { DebtSummary } from "./people-model";

// Vive con el marco de /contactos: al salir de las dos pestañas se destruye y nada se conserva entre visitas.
@Injectable()
export class PeopleOverview {
    private readonly api = inject(PeopleApi);
    private readonly auth = inject(AuthService);
    private scope: string;

    readonly summary = new Block<DebtSummary>();
    // Cada «Actualizar» sube el contador: la pestaña abierta repite sus propios pedidos.
    readonly refreshes = signal(0);

    constructor() {
        this.scope = this.userKey();
        effect(() => {
            const key = this.userKey();
            untracked(() => {
                if (key !== this.scope) {
                    this.scope = key;
                    this.reset();
                    this.load();
                }
            });
        });
        liveRefresh({
            kinds: ["installment"],
            scope: () => LIVE_ANY,
            reload: () => {
                this.refreshSilently();
            },
        });
        onModalOutcome(["contact-saved", "personal-debt-saved"], () => {
            this.refreshAll();
        });
    }

    load(): void {
        this.summary.load(this.api.summary());
    }

    // Recarga sin esqueleto y conservando lo mostrado si falla.
    refreshSilently(): void {
        if (this.summary.state().status === "ready") {
            this.summary.refresh(this.api.summary());
        }
    }

    refreshAll(): void {
        if (this.summary.loading()) {
            return;
        }
        this.load();
        this.refreshes.update((value) => value + 1);
    }

    reset(): void {
        this.summary.reset();
    }

    private userKey(): string {
        return this.auth.user()?.id ?? "";
    }
}
