import { Injectable, inject } from "@angular/core";
import {
    ApiError,
    expenseRejectionOf,
    type ExpenseRejection,
    isLimitRejection,
    type LimitedFailure,
} from "@app/core/api";
import { IntentKeys } from "@app/core/idempotency";
import { firstValueFrom } from "rxjs";
import type { Expense, SplitExpenseBody, UpdateExpenseBody } from "./expense-model";
import { ExpensesApi } from "./expenses-api.service";

export type ExpenseOutcome =
    | { kind: "created"; expense: Expense }
    | { kind: "updated"; expense: Expense }
    | { kind: "removed" }
    | LimitedFailure
    | { kind: "conflict" }
    | { kind: "invalid"; error: ApiError }
    | { kind: "forbidden" }
    | { kind: "gone" }
    | { kind: "unprocessable"; rejection: ExpenseRejection | null }
    | { kind: "throttled"; error: ApiError }
    | { kind: "unknown"; error: unknown };

function classify(error: unknown, withConflict = false): ExpenseOutcome {
    if (!(error instanceof ApiError)) {
        return { kind: "unknown", error };
    }
    if (isLimitRejection(error)) {
        return { kind: "limited", error };
    }
    switch (error.status) {
        case 400:
            return error.details.length > 0 ? { kind: "invalid", error } : { kind: "unknown", error };
        case 403:
            return { kind: "forbidden" };
        case 404:
            return { kind: "gone" };
        case 422:
            return { kind: "unprocessable", rejection: expenseRejectionOf(error) };
        case 409:
            return withConflict ? { kind: "conflict" } : { kind: "unknown", error };
        case 429:
            return { kind: "throttled", error };
        default:
            return { kind: "unknown", error };
    }
}

@Injectable({ providedIn: "root" })
export class ExpenseMutations {
    private readonly api = inject(ExpensesApi);
    private readonly keys = inject(IntentKeys);
    private readonly pending = new Map<string, Promise<ExpenseOutcome>>();

    // El ámbito es una apertura del diálogo: un segundo disparo comparte la petición en vuelo y solo un resultado
    // desconocido con el mismo cuerpo reutiliza la clave, de modo que el servidor devuelva el gasto en vez de duplicarlo.
    create(body: SplitExpenseBody, scope: string): Promise<ExpenseOutcome> {
        const inFlight = this.pending.get(scope);
        if (inFlight) {
            return inFlight;
        }
        const promise = firstValueFrom(this.api.split(body, this.keys.keyFor(scope, body)))
            .then(
                (expense): ExpenseOutcome => ({ kind: "created", expense }),
                (error: unknown): ExpenseOutcome => classify(error, true),
            )
            .then((outcome) => {
                this.keys.settle(scope, body, outcome.kind === "unknown" ? "unknown" : "definitive");
                return outcome;
            })
            .finally(() => {
                this.pending.delete(scope);
            });
        this.pending.set(scope, promise);
        return promise;
    }

    forget(scope: string): void {
        this.keys.forget(scope);
    }

    update(id: string, body: UpdateExpenseBody): Promise<ExpenseOutcome> {
        return this.once(
            `update:${id}`,
            () => firstValueFrom(this.api.update(id, body)),
            (expense) => ({
                kind: "updated",
                expense,
            }),
        );
    }

    remove(id: string): Promise<ExpenseOutcome> {
        return this.once(
            `remove:${id}`,
            () => firstValueFrom(this.api.remove(id)),
            () => ({ kind: "removed" }),
        );
    }

    private once<T>(
        key: string,
        request: () => Promise<T>,
        done: (value: T) => ExpenseOutcome,
    ): Promise<ExpenseOutcome> {
        const inFlight = this.pending.get(key);
        if (inFlight) {
            return inFlight;
        }
        const promise = request()
            .then(done, (error: unknown): ExpenseOutcome => classify(error, true))
            .finally(() => {
                this.pending.delete(key);
            });
        this.pending.set(key, promise);
        return promise;
    }
}
