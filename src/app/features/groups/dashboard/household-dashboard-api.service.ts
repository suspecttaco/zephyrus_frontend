import { inject, Injectable } from "@angular/core";
import { ApiClient } from "@app/core/api";
import { forkJoin, map } from "rxjs";
import {
    investmentsSummary,
    listsSummary,
    RECENT_EXPENSES,
    type ActivitySummary,
    type LoansSummary,
} from "./household-dashboard-model";

// Tope de página del servidor: las sumas salen de una sola petición.
const SUMMARY_LIMIT = 100;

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
                params: { query: { grupo: groupId, estado: "ACTIVE", page: 1, limit: SUMMARY_LIMIT } },
            })
            .pipe(
                map(({ data, total }): LoansSummary => ({
                    count: total,
                    remainingInCents: data.reduce((sum, loan) => sum + loan.remainingInCents, 0),
                })),
            );
    }

    openLists(groupId: string) {
        return this.api
            .get("/listas-compras", {
                params: { query: { grupo: groupId, estado: "OPEN", page: 1, limit: SUMMARY_LIMIT } },
            })
            .pipe(map(listsSummary));
    }

    activeInvestments(groupId: string) {
        return this.api
            .get("/inversiones", {
                params: { query: { grupo: groupId, estado: "ACTIVE", page: 1, limit: SUMMARY_LIMIT } },
            })
            .pipe(map(investmentsSummary));
    }

    activity(groupId: string, todayStart: string) {
        const today = this.api.get("/eventos", {
            params: { query: { grupo: groupId, from: todayStart, page: 1, limit: 1 } },
        });
        const last = this.api.get("/eventos", {
            params: { query: { grupo: groupId, sortBy: "occurredAt", order: "desc", page: 1, limit: 1 } },
        });
        return forkJoin([today, last]).pipe(
            map(([since, latest]): ActivitySummary => ({
                today: since.total,
                lastAt: latest.data[0]?.occurredAt ?? null,
            })),
        );
    }
}
