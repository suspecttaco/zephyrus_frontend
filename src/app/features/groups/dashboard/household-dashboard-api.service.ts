import { inject, Injectable } from "@angular/core";
import { ApiClient } from "@app/core/api";
import { forkJoin, map } from "rxjs";
import { RECENT_EXPENSES } from "./household-dashboard-model";

const LOANS_LIMIT = 100;

export interface LoansSummary {
    count: number;
    remainingInCents: number;
}

@Injectable({ providedIn: "root" })
export class HouseholdDashboardApi {
    private readonly api = inject(ApiClient);

    expenses(groupId: string, month: string) {
        return this.api.get("/gastos", {
            params: {
                query: {
                    grupo: groupId,
                    mes: month,
                    page: 1,
                    limit: RECENT_EXPENSES,
                    sortBy: "date",
                    order: "desc",
                },
            },
        });
    }

    budgets(groupId: string, month: string) {
        return this.api
            .get("/reportes/gasto-vs-presupuesto", { params: { query: { grupo: groupId, mes: month } } })
            .pipe(map(({ data }) => data));
    }

    openDebts(groupId: string) {
        const count = (estado: "ACTIVE" | "DISPUTED") =>
            this.api
                .get("/deudas-hogar", { params: { query: { grupo: groupId, estado, page: 1, limit: 1 } } })
                .pipe(map(({ total }) => total));
        return forkJoin([count("ACTIVE"), count("DISPUTED")]).pipe(map(([active, disputed]) => active + disputed));
    }

    activeLoans(groupId: string) {
        return this.api
            .get("/prestamos", {
                params: { query: { grupo: groupId, estado: "ACTIVE", page: 1, limit: LOANS_LIMIT } },
            })
            .pipe(
                map(({ data, total }): LoansSummary => ({
                    count: total,
                    remainingInCents: data.reduce((sum, loan) => sum + loan.remainingInCents, 0),
                })),
            );
    }
}
