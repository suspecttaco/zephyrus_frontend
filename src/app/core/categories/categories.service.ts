import { Injectable, effect, inject, signal, untracked } from "@angular/core";
import { firstValueFrom } from "rxjs";
import { AuthService } from "../auth";
import { CategoriesApi } from "./categories-api.service";
import { scopeKey, type Category, type CategoryScope } from "./category-model";

export type CategoriesStatus = "idle" | "loading" | "ready" | "error";

export interface CategoriesSnapshot {
    readonly status: CategoriesStatus;
    readonly items: readonly Category[];
    readonly limit: number;
    readonly used: number;
    readonly error: unknown;
}

const IDLE: CategoriesSnapshot = { status: "idle", items: [], limit: 0, used: 0, error: null };

@Injectable({ providedIn: "root" })
export class Categories {
    private readonly api = inject(CategoriesApi);
    private readonly auth = inject(AuthService);
    private readonly cache = signal<ReadonlyMap<string, CategoriesSnapshot>>(new Map());
    private readonly attempts = new Map<string, number>();
    private readonly inFlight = new Set<string>();
    private generation = 0;
    private userId = this.auth.user()?.id ?? null;

    constructor() {
        effect(() => {
            const id = this.auth.user()?.id ?? null;
            untracked(() => {
                if (id !== this.userId) {
                    this.userId = id;
                    this.generation++;
                    this.attempts.clear();
                    this.inFlight.clear();
                    this.cache.set(new Map());
                }
            });
        });
    }

    state(scope: CategoryScope): CategoriesSnapshot {
        return this.cache().get(scopeKey(scope)) ?? IDLE;
    }

    // Cada vista la pide al abrirse: otra persona del hogar puede haberla cambiado y no llega ningún aviso.
    load(scope: CategoryScope): void {
        if (!this.inFlight.has(scopeKey(scope))) {
            void this.fetch(scope);
        }
    }

    // Para quien solo rotula (filas, filtros): pide la lista si nadie lo hizo, sin repetirla por cada uno.
    ensure(scope: CategoryScope): void {
        if (untracked(() => this.state(scope)).status === "idle") {
            this.load(scope);
        }
    }

    refresh(scope: CategoryScope): Promise<void> {
        return this.fetch(scope);
    }

    // Lo ya mostrado no se vacía mientras llega la lista nueva ni si falla.
    private async fetch(scope: CategoryScope): Promise<void> {
        const key = scopeKey(scope);
        const generation = this.generation;
        const attempt = (this.attempts.get(key) ?? 0) + 1;
        this.attempts.set(key, attempt);
        this.inFlight.add(key);
        const ready = untracked(() => this.state(scope)).status === "ready";
        if (!ready) {
            this.put(key, { ...IDLE, status: "loading" });
        }
        const current = () => generation === this.generation && this.attempts.get(key) === attempt;
        try {
            const list = await firstValueFrom(this.api.list(scope));
            if (current()) {
                this.put(key, { status: "ready", items: list.data, limit: list.limit, used: list.used, error: null });
            }
        } catch (error) {
            if (current() && !ready) {
                this.put(key, { ...IDLE, status: "error", error });
            }
        } finally {
            if (current()) {
                this.inFlight.delete(key);
            }
        }
    }

    private put(key: string, snapshot: CategoriesSnapshot): void {
        this.cache.update((map) => new Map(map).set(key, snapshot));
    }
}
