import { Injectable, inject } from "@angular/core";
import { ApiClient } from "../api";
import type { CreateDebtBody, DebtStatus } from "./household-debts-model";

export const DEBTS_PAGE_SIZE = 20;

export type DebtRoleFilter = "acreedor" | "deudor";

export interface DebtsQuery {
    page: number;
    status?: DebtStatus | null;
    role?: DebtRoleFilter | null;
}

export type ResolveAction = "KEEP" | "CANCEL";

@Injectable({ providedIn: "root" })
export class HouseholdDebtsApi {
    private readonly api = inject(ApiClient);

    list(groupId: string, { page, status, role }: DebtsQuery) {
        return this.api.get("/deudas-hogar", {
            params: {
                query: {
                    grupo: groupId,
                    sortBy: "createdAt",
                    order: "desc",
                    limit: DEBTS_PAGE_SIZE,
                    page,
                    ...(status ? { estado: status } : {}),
                    ...(role ? { rol: role } : {}),
                },
            },
        });
    }

    summary(groupId: string) {
        return this.api.get("/deudas-hogar/resumen", { params: { query: { grupo: groupId } } });
    }

    get(id: string) {
        return this.api.get("/deudas-hogar/{id}", { params: { path: { id } } });
    }

    // El servidor rechaza `sortBy` en los cobros: ya vienen los más recientes primero.
    collections(id: string, page: number) {
        return this.api.get("/deudas-hogar/{id}/cobros", {
            params: { path: { id }, query: { page, limit: DEBTS_PAGE_SIZE } },
        });
    }

    create(body: CreateDebtBody, key: string) {
        return this.api.post("/deudas-hogar", { body, headers: { "Idempotency-Key": key } });
    }

    collect(id: string, amountInCents: number, key: string) {
        return this.api.post("/deudas-hogar/{id}/cobros", {
            params: { path: { id } },
            body: { amountInCents },
            headers: { "Idempotency-Key": key },
        });
    }

    dispute(id: string, reason: string) {
        return this.api.post("/deudas-hogar/{id}/disputar", { params: { path: { id } }, body: { reason } });
    }

    withdraw(id: string) {
        return this.api.post("/deudas-hogar/{id}/retirar-disputa", { params: { path: { id } }, body: {} });
    }

    resolve(id: string, action: ResolveAction) {
        return this.api.post("/deudas-hogar/{id}/resolver-disputa", { params: { path: { id } }, body: { action } });
    }

    setDueDate(id: string, dueDate: string | null) {
        return this.api.patch("/deudas-hogar/{id}/vencimiento", { params: { path: { id } }, body: { dueDate } });
    }

    cancel(id: string) {
        return this.api.post("/deudas-hogar/{id}/anular", { params: { path: { id } }, body: {} });
    }

    expenses(groupId: string, page: number) {
        return this.api.get("/gastos", {
            params: { query: { grupo: groupId, page, limit: DEBTS_PAGE_SIZE, sortBy: "date", order: "desc" } },
        });
    }

    expense(id: string) {
        return this.api.get("/gastos/{id}", { params: { path: { id } } });
    }
}
