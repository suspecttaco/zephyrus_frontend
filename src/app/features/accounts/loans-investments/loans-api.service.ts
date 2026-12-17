import { Injectable, inject } from "@angular/core";
import { ApiClient } from "@app/core/api";
import type { CreateLoanBody, Loan } from "./loans-investments-model";

export const LI_PAGE_SIZE = 20;
export const AGGREGATE_PAGE_SIZE = 100;

export interface LoansQuery {
    page: number;
    status?: Loan["status"] | null;
    lenderId?: string | null;
    borrowerId?: string | null;
}

export interface PageQuery {
    page: number;
    limit?: number;
}

// Ninguna escritura de préstamos admite `Idempotency-Key`: el servidor la ignora y duplicaría el registro.
@Injectable({ providedIn: "root" })
export class LoansApi {
    private readonly api = inject(ApiClient);

    list(groupId: string, { page, status, lenderId, borrowerId }: LoansQuery) {
        return this.api.get("/prestamos", {
            params: {
                query: {
                    grupo: groupId,
                    sortBy: "createdAt",
                    order: "desc",
                    limit: LI_PAGE_SIZE,
                    page,
                    ...(status ? { estado: status } : {}),
                    ...(lenderId ? { lenderId } : {}),
                    ...(borrowerId ? { borrowerId } : {}),
                },
            },
        });
    }

    get(id: string) {
        return this.api.get("/prestamos/{id}", { params: { path: { id } } });
    }

    create(body: CreateLoanBody) {
        return this.api.post("/prestamos", { body });
    }

    pay(id: string, amountInCents: number) {
        return this.api.post("/prestamos/{id}/abonos", { params: { path: { id } }, body: { amountInCents } });
    }

    liquidate(id: string) {
        return this.api.post("/prestamos/{id}/liquidar", { params: { path: { id } }, body: {} });
    }

    payments(id: string, { page, limit = LI_PAGE_SIZE }: PageQuery) {
        return this.api.get("/prestamos/{id}/abonos", {
            params: { path: { id }, query: { sortBy: "createdAt", order: "desc", limit, page } },
        });
    }
}
