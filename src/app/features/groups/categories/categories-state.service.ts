import { Injectable, effect, inject, untracked } from "@angular/core";
import { AuthService } from "@app/core/auth";
import { Block } from "@app/shared";
import { Subject, takeUntil } from "rxjs";
import { CategoriesApi } from "./categories-api.service";
import type { CategoryPage } from "./category-model";

export interface CategoryQuery {
    page: number;
    q: string | null;
}

// El catálogo es global: no depende del hogar y solo se reinicia al cambiar la persona.
@Injectable()
export class CategoriesState {
    private readonly api = inject(CategoriesApi);
    private readonly auth = inject(AuthService);
    private scope = this.auth.user()?.id ?? "";
    private query: CategoryQuery | null = null;
    private readonly cancel = new Subject<void>();

    readonly list = new Block<CategoryPage>();

    constructor() {
        effect(() => {
            const key = this.auth.user()?.id ?? "";
            untracked(() => {
                if (key !== this.scope) {
                    this.scope = key;
                    this.list.reset();
                    this.query = null;
                }
            });
        });
    }

    // Cada consulta cancela la anterior en la red: al teclear no se acumulan peticiones.
    load(query: CategoryQuery): void {
        this.query = query;
        this.cancel.next();
        this.list.load(this.api.list(query.page, query.q).pipe(takeUntil(this.cancel)));
    }

    reload(): void {
        if (this.query !== null && !this.list.loading()) {
            this.list.load(this.api.list(this.query.page, this.query.q));
        }
    }

    // Tras escribir: refresca la página visible sin esqueleto y sin vaciarla si falla.
    refreshSilently(): void {
        if (this.query !== null && this.list.state().status === "ready") {
            this.list.refresh(this.api.list(this.query.page, this.query.q));
        } else {
            this.reload();
        }
    }

    busy(): boolean {
        return this.list.loading();
    }
}
