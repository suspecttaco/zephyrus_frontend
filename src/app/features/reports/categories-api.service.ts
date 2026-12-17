import { Injectable, inject } from "@angular/core";
import { ApiClient } from "@app/core/api";

export const CATEGORIES_PAGE_SIZE = 20;

@Injectable({ providedIn: "root" })
export class CategoriesApi {
    private readonly api = inject(ApiClient);

    list(page: number, q: string | null) {
        return this.api.get("/categoriagastos", {
            params: {
                query: {
                    sortBy: "name",
                    order: "asc",
                    limit: CATEGORIES_PAGE_SIZE,
                    page,
                    ...(q === null ? {} : { q }),
                },
            },
        });
    }

    create(name: string) {
        return this.api.post("/categoriagastos", { body: { name } });
    }

    rename(id: string, name: string) {
        return this.api.patch("/categoriagastos/{id}", { params: { path: { id } }, body: { name } });
    }

    remove(id: string) {
        return this.api.delete("/categoriagastos/{id}", { params: { path: { id } } });
    }
}
