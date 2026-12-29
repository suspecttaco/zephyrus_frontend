import { ApiError, isFundsErrorCode, isLimitRejection, type LimitedFailure } from "@app/core/api";
import { firstValueFrom, type Observable } from "rxjs";

export type LiFailure =
    | LimitedFailure
    | { kind: "funds"; error: ApiError }
    | { kind: "forbidden" }
    | { kind: "conflict" }
    | { kind: "unprocessable" }
    | { kind: "validation"; error: ApiError }
    | { kind: "throttled"; error: ApiError }
    | { kind: "unknown"; error: unknown };

export type LiOutcome<T> = { kind: "ok"; value: T } | LiFailure;

// El código de fondos manda sobre el estado HTTP; el tipo de cuenta nunca entra en la decisión.
export function classify(error: unknown): LiFailure {
    if (!(error instanceof ApiError)) {
        return { kind: "unknown", error };
    }
    if (isLimitRejection(error)) {
        return { kind: "limited", error };
    }
    if (isFundsErrorCode(error.code)) {
        return { kind: "funds", error };
    }
    switch (error.status) {
        case 400:
            return error.details.length > 0 ? { kind: "validation", error } : { kind: "unknown", error };
        case 403:
            return { kind: "forbidden" };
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

// Un segundo disparo con el primero en vuelo comparte su promesa y ningún fallo se reintenta solo.
export class SingleFlight {
    private readonly pending = new Map<string, Promise<unknown>>();

    run<T>(key: string, send: () => Observable<T>): Promise<LiOutcome<T>> {
        const inFlight = this.pending.get(key);
        if (inFlight) {
            return inFlight as Promise<LiOutcome<T>>;
        }
        const promise = firstValueFrom(send())
            .then(
                (value): LiOutcome<T> => ({ kind: "ok", value }),
                (error: unknown): LiOutcome<T> => classify(error),
            )
            .finally(() => {
                this.pending.delete(key);
            });
        this.pending.set(key, promise);
        return promise;
    }
}
