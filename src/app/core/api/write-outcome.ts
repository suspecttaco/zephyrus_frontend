import { firstValueFrom, type Observable } from "rxjs";
import { ApiError } from "./api-error";
import { isLimitRejection, type LimitedFailure } from "./limit-messages";

export type WriteFailure =
    | LimitedFailure
    | { kind: "forbidden" }
    | { kind: "missing" }
    | { kind: "conflict" }
    | { kind: "unprocessable"; error: ApiError }
    | { kind: "validation"; error: ApiError }
    | { kind: "throttled"; error: ApiError }
    | { kind: "unavailable"; error: ApiError }
    | { kind: "timeout" }
    | { kind: "unknown"; error: unknown };

export type WriteOutcome<T> = { kind: "ok"; value: T } | WriteFailure;

// Se decide por estado y código, nunca por el texto del servidor.
export function classify(error: unknown): WriteFailure {
    if (!(error instanceof ApiError)) {
        return { kind: "unknown", error };
    }
    if (isLimitRejection(error)) {
        return { kind: "limited", error };
    }
    switch (error.status) {
        case 400:
            return error.details.length > 0 ? { kind: "validation", error } : { kind: "unknown", error };
        case 403:
            return { kind: "forbidden" };
        case 404:
            return { kind: "missing" };
        case 409:
            return { kind: "conflict" };
        case 422:
            return { kind: "unprocessable", error };
        case 429:
            return { kind: "throttled", error };
        case 503:
            return { kind: "unavailable", error };
        case 504:
            return { kind: "timeout" };
        default:
            return { kind: "unknown", error };
    }
}

// Un segundo disparo con el primero en vuelo comparte su promesa y ningún fallo se reintenta solo.
export class SingleFlight {
    private readonly pending = new Map<string, Promise<unknown>>();

    run<T>(key: string, send: () => Observable<T>): Promise<WriteOutcome<T>> {
        const inFlight = this.pending.get(key);
        if (inFlight) {
            return inFlight as Promise<WriteOutcome<T>>;
        }
        const promise = firstValueFrom(send())
            .then(
                (value): WriteOutcome<T> => ({ kind: "ok", value }),
                (error: unknown): WriteOutcome<T> => classify(error),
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
