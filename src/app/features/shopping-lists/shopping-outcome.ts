import { ApiError, groupFieldErrors, isLimitRejection, type LimitedFailure } from "@app/core/api";
import { firstValueFrom, type Observable } from "rxjs";

export type ShoppingFailure =
    | LimitedFailure
    | { kind: "invalid"; fields: Map<string, string[]>; error: ApiError }
    | { kind: "forbidden" }
    | { kind: "notFound" }
    | { kind: "conflict" }
    | { kind: "unknown"; error: unknown };

export type ShoppingOutcome<T> = { kind: "ok"; value: T } | ShoppingFailure;

// Se decide por estado, nunca por el texto del servidor; 429, red y 5xx caen en «unknown» (no confirmado).
export function classify(error: unknown): ShoppingFailure {
    if (!(error instanceof ApiError)) {
        return { kind: "unknown", error };
    }
    if (isLimitRejection(error)) {
        return { kind: "limited", error };
    }
    switch (error.status) {
        case 400:
            return error.details.length > 0
                ? { kind: "invalid", fields: groupFieldErrors(error), error }
                : { kind: "unknown", error };
        case 403:
            return { kind: "forbidden" };
        case 404:
            return { kind: "notFound" };
        case 409:
            return { kind: "conflict" };
        default:
            return { kind: "unknown", error };
    }
}

// Un segundo disparo con el primero en vuelo comparte su promesa; ningún fallo se reintenta solo.
export class SingleFlight {
    private readonly pending = new Map<string, Promise<unknown>>();

    run<T>(key: string, send: () => Observable<T>): Promise<ShoppingOutcome<T>> {
        const inFlight = this.pending.get(key);
        if (inFlight) {
            return inFlight as Promise<ShoppingOutcome<T>>;
        }
        const promise = firstValueFrom(send())
            .then(
                (value): ShoppingOutcome<T> => ({ kind: "ok", value }),
                (error: unknown): ShoppingOutcome<T> => classify(error),
            )
            .finally(() => {
                this.pending.delete(key);
            });
        this.pending.set(key, promise);
        return promise;
    }

    busy(key: string): boolean {
        return this.pending.has(key);
    }
}
