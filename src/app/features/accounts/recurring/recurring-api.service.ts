import { Injectable, inject } from "@angular/core";
import { ApiClient, type paths } from "@app/core/api";
import type { ConfirmBody, FixedMovementBody, PaymentBody } from "./recurring-model";

export type ListQuery = NonNullable<paths["/pagos-recurrentes"]["get"]["parameters"]["query"]>;

export interface OccurrencesQuery {
    from: string;
    to: string;
    page: number;
    limit: number;
    paymentId?: string;
    accountId?: string;
}

@Injectable({ providedIn: "root" })
export class RecurringApi {
    private readonly api = inject(ApiClient);

    list(query: ListQuery) {
        const clean: ListQuery = {};
        for (const [key, value] of Object.entries(query)) {
            if (value !== "") {
                (clean as Record<string, unknown>)[key] = value;
            }
        }
        return this.api.get("/pagos-recurrentes", { params: { query: clean } });
    }

    get(id: string) {
        return this.api.get("/pagos-recurrentes/{id}", { params: { path: { id } } });
    }

    create(body: PaymentBody) {
        return this.api.post("/pagos-recurrentes", { body });
    }

    update(id: string, body: PaymentBody) {
        return this.api.put("/pagos-recurrentes/{id}", { params: { path: { id } }, body });
    }

    remove(id: string) {
        return this.api.delete("/pagos-recurrentes/{id}", { params: { path: { id } } });
    }

    occurrences({ from, to, page, limit, paymentId, accountId }: OccurrencesQuery) {
        const query: { from: string; to: string; page: number; limit: number; paymentId?: string; accountId?: string } =
            { from, to, page, limit: Math.min(limit, 100) };
        if (paymentId !== undefined && paymentId !== "") {
            query.paymentId = paymentId;
        }
        if (accountId !== undefined && accountId !== "") {
            query.accountId = accountId;
        }
        return this.api.get("/pagos-recurrentes/ocurrencias", { params: { query } });
    }

    confirm(id: string, body: ConfirmBody) {
        return this.api.post("/pagos-recurrentes/{id}/confirmaciones", { params: { path: { id } }, body });
    }

    getMovement(accountId: string, movementId: string) {
        return this.api.get("/accounts/{accountId}/movements/{movementId}", {
            params: { path: { accountId, movementId } },
        });
    }

    updateMovement(accountId: string, movementId: string, body: FixedMovementBody) {
        return this.api.put("/accounts/{accountId}/movements/{movementId}", {
            params: { path: { accountId, movementId } },
            body,
        });
    }
}
