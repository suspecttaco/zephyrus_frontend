import { Injectable, inject } from "@angular/core";
import { ApiClient } from "@app/core/api";
import { map } from "rxjs";
import type { SplitExpenseBody, UpdateExpenseBody } from "./expense-model";

export const PAGE_SIZE = 20;

export interface ExpensesQuery {
    groupId: string;
    page: number;
    month: string | null;
    categoryId: string | null;
}

export interface PeriodTotal {
    totalInCents: number;
    count: number;
    byCategory: readonly { categoryId: string; categoryName: string; totalInCents: number }[];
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

    split(body: SplitExpenseBody) {
        return this.api.post("/gastos/repartir", { body });
    }

    update(id: string, body: UpdateExpenseBody) {
        return this.api.patch("/gastos/{id}", { params: { path: { id } }, body });
    }

    remove(id: string) {
        return this.api.delete("/gastos/{id}", { params: { path: { id } } });
    }

    categories() {
        return this.api.get("/categoriagastos", { params: { query: { limit: 100 } } });
    }

    periodTotal(groupId: string, month: string) {
        return this.api
            .get("/reportes/distribucion-gastos", { params: { query: { grupo: groupId, mes: month } } })
            .pipe(
                map(({ data }): PeriodTotal => {
                    const { totalInCents, expenseCount, byCategory } = data.household;
                    return { totalInCents, count: expenseCount, byCategory };
                }),
            );
    }
}
