import { ApiError, isLimitRejection, type LimitedFailure } from "@app/core/api";
import { firstValueFrom, type Observable } from "rxjs";

export type AdminFailure =
    | LimitedFailure
    | { kind: "forbidden" }
    | { kind: "notFound" }
    | { kind: "conflict" }
    | { kind: "invalid"; error: ApiError }
    | { kind: "failed"; error: unknown; unknownResult: boolean };

export type AdminOutcome<T> = { kind: "ok"; value: T } | AdminFailure;

// Una red caída o un 5xx puede haber llegado a aplicar el cambio: la lista se recarga antes de dejar reintentar.
export function classify(error: unknown): AdminFailure {
    if (!(error instanceof ApiError)) {
        return { kind: "failed", error, unknownResult: true };
    }
    if (isLimitRejection(error)) {
        return { kind: "limited", error };
    }
    switch (error.status) {
        case 400:
            return { kind: "invalid", error };
        case 403:
            return { kind: "forbidden" };
        case 404:
            return { kind: "notFound" };
        case 409:
            return { kind: "conflict" };
        default:
            return { kind: "failed", error, unknownResult: error.code === "network_error" || error.status >= 500 };
    }
}

export class SingleFlight {
    private readonly pending = new Map<string, Promise<unknown>>();

    run<T>(key: string, send: () => Observable<T>): Promise<AdminOutcome<T>> {
        const inFlight = this.pending.get(key);
        if (inFlight) {
            return inFlight as Promise<AdminOutcome<T>>;
        }
        const promise = firstValueFrom(send())
            .then(
                (value): AdminOutcome<T> => ({ kind: "ok", value }),
                (error: unknown): AdminOutcome<T> => classify(error),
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
