import { Injectable, inject } from "@angular/core";
import { ApiClient } from "@app/core/api";
import type { CategoryScope } from "./category-model";

@Injectable({ providedIn: "root" })
export class CategoriesApi {
    private readonly api = inject(ApiClient);

    list(scope: CategoryScope) {
        return scope.kind === "personal"
            ? this.api.get("/categorias")
            : this.api.get("/grupos/{id}/categorias", { params: { path: { id: scope.groupId } } });
    }

    create(scope: CategoryScope, name: string) {
        return scope.kind === "personal"
            ? this.api.post("/categorias", { body: { name } })
            : this.api.post("/grupos/{id}/categorias", {
                  params: { path: { id: scope.groupId } },
                  body: { name },
              });
    }

    rename(scope: CategoryScope, categoryId: string, name: string) {
        return scope.kind === "personal"
            ? this.api.patch("/categorias/{categoryId}", { params: { path: { categoryId } }, body: { name } })
            : this.api.patch("/grupos/{id}/categorias/{categoryId}", {
                  params: { path: { id: scope.groupId, categoryId } },
                  body: { name },
              });
    }

    remove(scope: CategoryScope, categoryId: string) {
        return scope.kind === "personal"
            ? this.api.delete("/categorias/{categoryId}", { params: { path: { categoryId } } })
            : this.api.delete("/grupos/{id}/categorias/{categoryId}", {
                  params: { path: { id: scope.groupId, categoryId } },
              });
    }

    restore(scope: CategoryScope, categoryId: string) {
        return scope.kind === "personal"
            ? this.api.post("/categorias/{categoryId}/restaurar", { params: { path: { categoryId } } })
            : this.api.post("/grupos/{id}/categorias/{categoryId}/restaurar", {
                  params: { path: { id: scope.groupId, categoryId } },
              });
    }
}
