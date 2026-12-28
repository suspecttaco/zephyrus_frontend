import { Injectable, computed, effect, inject, signal, untracked } from "@angular/core";
import { ApiClient, type components } from "@app/core/api";
import { firstValueFrom } from "rxjs";
import { AuthService } from "./auth.service";

export type AuthMethods = components["schemas"]["AuthMethods"];

interface Entry {
    readonly userId: string;
    readonly methods: AuthMethods | null;
    readonly error: unknown;
}

// No se guarda en el navegador: otro dispositivo puede cambiar la contraseña o el vínculo.
@Injectable({ providedIn: "root" })
export class AuthMethodsStore {
    private readonly api = inject(ApiClient);
    private readonly auth = inject(AuthService);
    private readonly entry = signal<Entry | null>(null);
    private inflight: { userId: string; done: Promise<void> } | null = null;

    private readonly current = computed(() => {
        const entry = this.entry();
        return entry && entry.userId === this.auth.user()?.id ? entry : null;
    });
    readonly methods = computed(() => this.current()?.methods ?? null);
    readonly error = computed(() => this.current()?.error ?? null);

    constructor() {
        effect(() => {
            if (this.auth.user() === null) {
                untracked(() => {
                    this.entry.set(null);
                    this.inflight = null;
                });
            }
        });
    }

    // Una lectura anterior sigue a la vista mientras llega la nueva.
    load(): Promise<void> {
        const userId = this.auth.user()?.id;
        if (userId === undefined) {
            return Promise.resolve();
        }
        if (this.inflight?.userId === userId) {
            return this.inflight.done;
        }
        this.entry.set({ userId, methods: this.methods(), error: null });
        const request = { userId, done: Promise.resolve() };
        this.inflight = request;
        request.done = this.fetch(userId).finally(() => {
            if (this.inflight === request) {
                this.inflight = null;
            }
        });
        return request.done;
    }

    passwordSaved(): void {
        this.patch({ hasPassword: true });
    }

    googleUnlinked(): void {
        this.patch({ google: null });
    }

    // Una lectura en marcha es anterior al cambio.
    refresh(): Promise<void> {
        this.inflight = null;
        return this.load();
    }

    private patch(change: Partial<AuthMethods>): void {
        const entry = this.current();
        if (entry?.methods) {
            this.entry.set({ ...entry, methods: { ...entry.methods, ...change } });
        }
        void this.refresh();
    }

    private async fetch(userId: string): Promise<void> {
        const request = this.inflight;
        try {
            const methods = await firstValueFrom(this.api.get("/auth/methods"));
            if (this.inflight === request) {
                this.entry.set({ userId, methods, error: null });
            }
        } catch (error) {
            const previous = this.methods();
            if (this.inflight === request) {
                this.entry.set({ userId, methods: previous, error: previous ? null : error });
            }
        }
    }
}
