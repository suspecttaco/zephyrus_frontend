import { Injectable, effect, inject, untracked } from "@angular/core";
import { ApiError } from "@app/core/api";
import { AuthService } from "@app/core/auth";
import { ActiveGroup } from "@app/core/groups";
import { liveRefresh } from "@app/core/realtime";
import { Block } from "@app/shared";
import { ActivityApi, type ActivityQuery, type DomainEventPage } from "./activity-api.service";

function isMissing(error: unknown): boolean {
    return error instanceof ApiError && (error.status === 403 || error.status === 404);
}

// Vive con la pantalla: al salir de /actividad se destruye y nada se conserva entre visitas.
@Injectable()
export class ActivityState {
    private readonly api = inject(ActivityApi);
    private readonly active = inject(ActiveGroup);
    private readonly auth = inject(AuthService);
    private query: ActivityQuery | null = null;
    private scope: string;

    readonly list = new Block<DomainEventPage>((error) => {
        const id = this.active.activeId();
        if (id !== null && isMissing(error)) {
            this.active.drop(id);
        }
    });

    constructor() {
        this.scope = this.key();
        effect(() => {
            const key = this.key();
            untracked(() => {
                if (key !== this.scope) {
                    this.scope = key;
                    this.list.reset();
                    this.query = null;
                }
            });
        });
        // Solo la primera página sigue en vivo: las demás no deben moverse mientras se leen.
        liveRefresh({
            kinds: ["balance"],
            scope: () => this.active.activeId(),
            reload: () => {
                if (this.query !== null && this.query.page === 1 && this.query.grupo === this.active.activeId()) {
                    this.list.refresh(this.api.list(this.query));
                }
            },
        });
    }

    load(query: ActivityQuery): void {
        this.query = query;
        this.list.load(this.api.list(query));
    }

    reload(): void {
        if (this.query !== null) {
            this.list.load(this.api.list(this.query));
        }
    }

    private key(): string {
        return `${this.auth.user()?.id ?? ""}|${this.active.activeId() ?? ""}`;
    }
}
