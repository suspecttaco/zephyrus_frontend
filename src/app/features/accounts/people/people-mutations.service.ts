import { Injectable, inject } from "@angular/core";
import { ApiError, availableInCentsOf, isFundsErrorCode, isLimitRejection, type LimitedFailure } from "@app/core/api";
import { IntentKeys } from "@app/core/idempotency";
import { firstValueFrom, type Observable } from "rxjs";
import { PeopleApi } from "./people-api.service";
import type {
    CollectBody,
    CollectContactBody,
    CollectResult,
    Contact,
    ContactCollectionResult,
    CreateContactBody,
    CreateDebtBody,
    PersonalDebt,
    UpdateContactBody,
} from "./people-model";

export type PeopleFailure =
    | LimitedFailure
    | { kind: "invalid"; error: ApiError }
    | { kind: "forbidden" }
    | { kind: "gone" }
    | { kind: "conflict"; error: ApiError }
    | { kind: "funds"; error: ApiError; availableInCents: number | null }
    | { kind: "unprocessable"; error: ApiError }
    | { kind: "throttled"; error: ApiError }
    | { kind: "unknown"; error: unknown };

export type ContactOutcome = { kind: "done"; contact: Contact } | PeopleFailure;
export type RemoveOutcome = { kind: "done" } | PeopleFailure;
export type DebtOutcome = { kind: "done"; debt: PersonalDebt } | PeopleFailure;
export type CollectOutcome =
    { kind: "done"; debt: PersonalDebt; collection: CollectResult["collection"] } | PeopleFailure;

export type ContactCollectOutcome = { kind: "done"; result: ContactCollectionResult } | PeopleFailure;

export function classifyFailure(error: unknown): PeopleFailure {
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
            return isFundsErrorCode(error.code)
                ? { kind: "funds", error, availableInCents: availableInCentsOf(error) }
                : { kind: "conflict", error };
        case 422:
            return { kind: "unprocessable", error };
        case 429:
            return { kind: "throttled", error };
        default:
            return { kind: "unknown", error };
    }
}

@Injectable({ providedIn: "root" })
export class PeopleMutations {
    private readonly api = inject(PeopleApi);
    private readonly keys = inject(IntentKeys);
    private readonly pending = new Map<string, Promise<unknown>>();

    createContact(body: CreateContactBody): Promise<ContactOutcome> {
        return this.once(
            "persona|crear",
            () => this.api.createContact(body),
            (contact) => ({ kind: "done", contact }),
        );
    }

    updateContact(id: string, patch: UpdateContactBody): Promise<ContactOutcome> {
        return this.once(
            `persona|${id}|editar`,
            () => this.api.updateContact(id, patch),
            (contact) => ({ kind: "done", contact }),
        );
    }

    archive(id: string): Promise<ContactOutcome> {
        return this.once(
            `persona|${id}|archivar`,
            () => this.api.archive(id),
            (contact) => ({ kind: "done", contact }),
        );
    }

    restore(id: string): Promise<ContactOutcome> {
        return this.once(
            `persona|${id}|restaurar`,
            () => this.api.restore(id),
            (contact) => ({ kind: "done", contact }),
        );
    }

    remove(id: string): Promise<RemoveOutcome> {
        return this.once(
            `persona|${id}|eliminar`,
            () => this.api.removeContact(id),
            () => ({ kind: "done" }),
        );
    }

    // El ámbito es una apertura del diálogo: solo un resultado desconocido con el mismo cuerpo reutiliza la clave.
    createDebt(body: CreateDebtBody, scope = `deuda|crear|${body.contactId}`): Promise<DebtOutcome> {
        return this.once(
            scope,
            () => this.api.createDebt(body, this.keys.keyFor(scope, body)),
            (debt) => ({ kind: "done", debt }),
            (outcome) => {
                this.keys.settle(scope, body, outcome.kind === "unknown" ? "unknown" : "definitive");
            },
        );
    }

    forget(scope: string): void {
        this.keys.forget(scope);
    }

    collect(id: string, body: CollectBody): Promise<CollectOutcome> {
        const scope = `cobro|${id}`;
        return this.once(
            scope,
            () => this.api.collect(id, body, this.keys.keyFor(scope, body)),
            ({ debt, collection }: CollectResult) => ({ kind: "done", debt, collection }),
            (outcome) => {
                this.keys.settle(scope, body, outcome.kind === "unknown" ? "unknown" : "definitive");
            },
        );
    }

    collectContact(contactId: string, body: CollectContactBody): Promise<ContactCollectOutcome> {
        // Con el cuerpo en el ámbito, otro cobro en vuelo no comparte la promesa ni pisa la clave de este.
        const scope = `cobro-contacto|${contactId}|${JSON.stringify(body)}`;
        return this.once(
            scope,
            () => this.api.collectContact(contactId, body, this.keys.keyFor(scope, body)),
            (result) => ({ kind: "done", result }),
            (outcome) => {
                this.keys.settle(scope, body, outcome.kind === "unknown" ? "unknown" : "definitive");
            },
        );
    }

    setDueDate(id: string, dueDate: string | null): Promise<DebtOutcome> {
        return this.once(
            `vencimiento|${id}`,
            () => this.api.setDueDate(id, dueDate),
            (debt) => ({ kind: "done", debt }),
        );
    }

    cancel(id: string): Promise<DebtOutcome> {
        return this.once(
            `anular|${id}`,
            () => this.api.cancelDebt(id),
            (debt) => ({ kind: "done", debt }),
        );
    }

    // Un segundo disparo con el primero en vuelo comparte su promesa y ningún fallo se reintenta solo.
    private once<T, R extends { kind: string }>(
        key: string,
        send: () => Observable<T>,
        done: (value: T) => R,
        settled?: (outcome: R | PeopleFailure) => void,
    ): Promise<R | PeopleFailure> {
        const inFlight = this.pending.get(key);
        if (inFlight) {
            return inFlight as Promise<R | PeopleFailure>;
        }
        const promise = firstValueFrom(send())
            .then(
                (value): R | PeopleFailure => done(value),
                (error: unknown): R | PeopleFailure => classifyFailure(error),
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
