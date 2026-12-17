import { Injectable, inject } from "@angular/core";
import { ApiClient } from "@app/core/api";
import type { CreateBudgetBody } from "./reports-model";

export const BUDGETS_PAGE_SIZE = 20;

// El servidor no admite `Idempotency-Key` aquí: un segundo alta idéntico responde 409.
@Injectable({ providedIn: "root" })
export class BudgetsApi {
    private readonly api = inject(ApiClient);

    list(groupId: string, page: number) {
        return this.api.get("/presupuestos", {
            params: { query: { grupo: groupId, sortBy: "periodStart", order: "desc", limit: BUDGETS_PAGE_SIZE, page } },
        });
    }

    create(body: CreateBudgetBody) {
        return this.api.post("/presupuestos", { body });
    }
}
