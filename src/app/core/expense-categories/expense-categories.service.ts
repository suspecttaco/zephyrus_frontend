import { Injectable, effect, inject, signal, untracked } from "@angular/core";
import { firstValueFrom } from "rxjs";
import { ApiClient, type components } from "../api";
import { AuthService } from "../auth";

export type Category = components["schemas"]["Category"];

export type CategoriesStatus = "idle" | "loading" | "ready" | "error";

@Injectable({ providedIn: "root" })
export class ExpenseCategories {
    private readonly api = inject(ApiClient);
    private readonly auth = inject(AuthService);
    private readonly state = signal<readonly Category[] | null>(null);
    private readonly statusState = signal<CategoriesStatus>("idle");
    private attempt = 0;
    private userId = this.auth.user()?.id ?? null;

    readonly categories = this.state.asReadonly();
    readonly status = this.statusState.asReadonly();

    constructor() {
        effect(() => {
            const id = this.auth.user()?.id ?? null;
            untracked(() => {
                if (id !== this.userId) {
                    this.userId = id;
                    this.attempt++;
                    this.state.set(null);
                    this.statusState.set("idle");
                }
            });
        });
    }

    byId(id: string): Category | undefined {
        return this.state()?.find((category) => category.id === id);
    }

    load(): void {
        const status = this.statusState();
        if (status === "idle" || status === "error") {
            void this.fetch();
        }
    }

    // Tras escribir en el catálogo: conserva lo mostrado mientras llega la lista nueva y, si falla, no lo vacía.
    reload(): void {
        void this.refresh();
    }

    refresh(): Promise<void> {
        return this.fetch(this.state() !== null);
    }

    private async fetch(keepVisible = false): Promise<void> {
        const current = ++this.attempt;
        if (!keepVisible) {
            this.statusState.set("loading");
        }
        try {
            const page = await firstValueFrom(this.api.get("/categoriagastos", { params: { query: { limit: 100 } } }));
            if (current === this.attempt) {
                this.state.set(page.data);
                this.statusState.set("ready");
            }
        } catch {
            if (current === this.attempt && !keepVisible) {
                this.statusState.set("error");
            }
        }
    }
}
