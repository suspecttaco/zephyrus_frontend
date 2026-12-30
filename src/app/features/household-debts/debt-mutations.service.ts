import { Injectable, inject } from "@angular/core";
import { ApiError, isLimitRejection, type LimitedFailure } from "@app/core/api";
import {
    HouseholdDebtsApi,
    type CollectResult,
    type CreateDebtBody,
    type DebtCollection,
    type HouseholdDebt,
    type ResolveAction,
} from "@app/core/household-debts";
import { firstValueFrom, type Observable } from "rxjs";
import { IntentKeys } from "@app/core/idempotency";

export type DebtFailure =
    | LimitedFailure
    | { kind: "invalid"; error: ApiError }
    | { kind: "forbidden" }
    | { kind: "gone" }
    | { kind: "conflict" }
    | { kind: "unprocessable"; error: ApiError }
    | { kind: "throttled"; error: ApiError }
    | { kind: "unknown"; error: unknown };

interface DoneDebt {
    kind: "done";
    debt: HouseholdDebt;
}

interface DoneCollect {
    kind: "done";
    debt: HouseholdDebt;
    collection: DebtCollection;
}

export type CreateOutcome = DoneDebt | DebtFailure;
export type CollectOutcome = DoneCollect | DebtFailure;
export type TransitionOutcome = DoneDebt | DebtFailure;

function classify(error: unknown): DebtFailure {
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
        case 409:
            return { kind: "conflict" };
        case 422:
            return { kind: "unprocessable", error };
        case 429:
            return { kind: "throttled", error };
        default:
            return { kind: "unknown", error };
    }
}

@Injectable({ providedIn: "root" })
export class DebtMutations {
    private readonly api = inject(HouseholdDebtsApi);
    private readonly keys = inject(IntentKeys);
    private readonly pending = new Map<string, Promise<unknown>>();

    // El ámbito es una apertura del diálogo: solo un resultado desconocido con el mismo cuerpo reutiliza la clave.
    create(body: CreateDebtBody, scope = `crear|${body.groupId}|${body.debtorId}`): Promise<CreateOutcome> {
        return this.once(
            scope,
            () => this.api.create(body, this.keys.keyFor(scope, body)),
            (debt): DoneDebt => ({ kind: "done", debt }),
            (outcome) => {
                this.keys.settle(scope, body, outcome.kind === "unknown" ? "unknown" : "definitive");
            },
        );
    }

    forget(scope: string): void {
        this.keys.forget(scope);
    }

    collect(id: string, amountInCents: number): Promise<CollectOutcome> {
        const scope = `cobro|${id}`;
        const body = { amountInCents };
        return this.once(
            scope,
            () => this.api.collect(id, amountInCents, this.keys.keyFor(scope, body)),
            ({ debt, collection }: CollectResult): DoneCollect => ({ kind: "done", debt, collection }),
            (outcome) => {
                this.keys.settle(scope, body, outcome.kind === "unknown" ? "unknown" : "definitive");
            },
        );
    }

    dispute(id: string, reason: string): Promise<TransitionOutcome> {
        return this.transition(`disputar|${id}`, () => this.api.dispute(id, reason));
    }

    withdraw(id: string): Promise<TransitionOutcome> {
        return this.transition(`retirar|${id}`, () => this.api.withdraw(id));
    }

    resolve(id: string, action: ResolveAction): Promise<TransitionOutcome> {
        return this.transition(`resolver|${id}`, () => this.api.resolve(id, action));
    }

    setDueDate(id: string, dueDate: string | null): Promise<TransitionOutcome> {
        return this.transition(`vencimiento|${id}`, () => this.api.setDueDate(id, dueDate));
    }

    cancel(id: string): Promise<TransitionOutcome> {
        return this.transition(`anular|${id}`, () => this.api.cancel(id));
    }

    private transition(key: string, send: () => Observable<HouseholdDebt>): Promise<TransitionOutcome> {
        return this.once(key, send, (debt): DoneDebt => ({ kind: "done", debt }));
    }

    // Un segundo disparo con el primero en vuelo comparte su promesa y ningún fallo se reintenta solo.
    private once<T, R extends { kind: string }>(
        key: string,
        send: () => Observable<T>,
        done: (value: T) => R,
        settled?: (outcome: R | DebtFailure) => void,
    ): Promise<R | DebtFailure> {
        const inFlight = this.pending.get(key);
        if (inFlight) {
            return inFlight as Promise<R | DebtFailure>;
        }
        const promise = firstValueFrom(send())
            .then(
                (value): R | DebtFailure => done(value),
                (error: unknown): R | DebtFailure => classify(error),
            )
            .then((outcome) => {
                settled?.(outcome);
                return outcome;
            })
            .finally(() => {
                this.pending.delete(key);
            });
        this.pending.set(key, promise);
        return promise;
    }
}
