import { Injectable, inject } from "@angular/core";
import { ApiError } from "@app/core/api";
import { firstValueFrom } from "rxjs";
import type { Expense, SplitExpenseBody } from "./expense-model";
import { ExpensesApi } from "./expenses-api.service";

export type ExpenseOutcome =
    | { kind: "created"; expense: Expense }
    | { kind: "invalid"; error: ApiError }
    | { kind: "forbidden" }
    | { kind: "gone" }
    | { kind: "unprocessable" }
    | { kind: "throttled"; error: ApiError }
    | { kind: "unknown"; error: unknown };

function classify(error: unknown): ExpenseOutcome {
    if (!(error instanceof ApiError)) {
        return { kind: "unknown", error };
    }
    switch (error.status) {
        case 400:
            return error.details.length > 0 ? { kind: "invalid", error } : { kind: "unknown", error };
        case 403:
            return { kind: "forbidden" };
        case 404:
            return { kind: "gone" };
        case 422:
            return { kind: "unprocessable" };
        case 429:
            return { kind: "throttled", error };
        default:
            return { kind: "unknown", error };
    }
}

@Injectable({ providedIn: "root" })
export class ExpenseMutations {
    private readonly api = inject(ExpensesApi);
    private readonly pending = new Map<string, Promise<ExpenseOutcome>>();

    // Sin clave de idempotencia en el servidor, un segundo disparo del mismo hogar comparte la petición en vuelo.
    create(body: SplitExpenseBody): Promise<ExpenseOutcome> {
        const inFlight = this.pending.get(body.groupId);
        if (inFlight) {
            return inFlight;
        }
        const promise = firstValueFrom(this.api.split(body))
            .then(
                (expense): ExpenseOutcome => ({ kind: "created", expense }),
                (error: unknown): ExpenseOutcome => classify(error),
            )
            .finally(() => {
                this.pending.delete(body.groupId);
            });
        this.pending.set(body.groupId, promise);
        return promise;
    }
}
