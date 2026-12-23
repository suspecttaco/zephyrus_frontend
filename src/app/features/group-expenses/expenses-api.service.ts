import { Injectable, inject } from "@angular/core";
import { ApiClient } from "@app/core/api";
import type { SplitExpenseBody, UpdateExpenseBody } from "./expense-model";

export const PAGE_SIZE = 20;

export interface ExpensesQuery {
    groupId: string;
    page: number;
    month: string | null;
    categoryId: string | null;
}

@Injectable({ providedIn: "root" })
export class ExpensesApi {
    private readonly api = inject(ApiClient);

    list({ groupId, page, month, categoryId }: ExpensesQuery) {
        return this.api.get("/gastos", {
            params: {
                query: {
                    grupo: groupId,
                    page,
                    limit: PAGE_SIZE,
                    sortBy: "date",
                    order: "desc",
                    ...(month === null ? {} : { mes: month }),
                    ...(categoryId === null ? {} : { categoria: categoryId }),
                },
            },
        });
    }

    get(id: string) {
        return this.api.get("/gastos/{id}", { params: { path: { id } } });
    }

    split(body: SplitExpenseBody, key: string) {
        return this.api.post("/gastos/repartir", { body, headers: { "Idempotency-Key": key } });
    }

    update(id: string, body: UpdateExpenseBody) {
        return this.api.patch("/gastos/{id}", { params: { path: { id } }, body });
    }

    remove(id: string) {
        return this.api.delete("/gastos/{id}", { params: { path: { id } } });
    }
}
