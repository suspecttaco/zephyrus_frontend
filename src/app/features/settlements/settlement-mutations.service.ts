import { Injectable, inject } from "@angular/core";
import { ApiError, isLimitRejection, type LimitedFailure } from "@app/core/api";
import {
    SettlementsApi,
    type Settlement,
    type SettlementBody,
    type SettleResult,
    type TransitionAction,
} from "@app/core/settlements";
import { firstValueFrom, type Observable } from "rxjs";

export type SettlementFailure =
    | LimitedFailure
    | { kind: "invalid"; error: ApiError }
    | { kind: "forbidden" }
    | { kind: "gone" }
    | { kind: "conflict" }
    | { kind: "unprocessable" }
    | { kind: "throttled"; error: ApiError }
    | { kind: "unknown"; error: unknown };

export type SettleOutcome = { kind: "done"; settlement: SettleResult } | SettlementFailure;
export type CreateOutcome = { kind: "done"; settlement: Settlement } | SettlementFailure;
export type TransitionOutcome = { kind: "done"; settlement: Settlement } | SettlementFailure;
export type RemoveOutcome = { kind: "done" } | SettlementFailure;

function classify(error: unknown): SettlementFailure {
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
            return { kind: "unprocessable" };
        case 429:
            return { kind: "throttled", error };
        default:
            return { kind: "unknown", error };
    }
}

@Injectable({ providedIn: "root" })
export class SettlementMutations {
    private readonly api = inject(SettlementsApi);
    private readonly pending = new Map<string, Promise<unknown>>();

    settle(body: SettlementBody): Promise<SettleOutcome> {
        return this.once(`settle|${body.groupId}|${body.fromUserId}|${body.toUserId}`, this.api.settle(body));
    }

    create(body: SettlementBody): Promise<CreateOutcome> {
        return this.once(`create|${body.groupId}|${body.fromUserId}|${body.toUserId}`, this.api.create(body));
    }

    transition(id: string, action: TransitionAction, notes?: string): Promise<TransitionOutcome> {
        return this.once(`transition|${id}`, this.api.transition(id, action, notes));
    }

    remove(id: string): Promise<RemoveOutcome> {
        return this.once(`remove|${id}`, this.api.remove(id), () => ({ kind: "done" }));
    }

    // Sin clave de idempotencia en el servidor un segundo envío registra otro pago: el mismo disparo comparte el vuelo
    // y ningún fallo se reintenta solo.
    private once<T, R>(key: string, source: Observable<T>, done?: (value: T) => { kind: "done" }): Promise<R> {
        const inFlight = this.pending.get(key);
        if (inFlight) {
            return inFlight as Promise<R>;
        }
        const promise = firstValueFrom(source)
            .then(
                (value) => (done ? done(value) : { kind: "done", settlement: value }),
                (error: unknown) => classify(error),
            )
            .finally(() => {
                this.pending.delete(key);
            });
        this.pending.set(key, promise);
        return promise as Promise<R>;
    }
}
