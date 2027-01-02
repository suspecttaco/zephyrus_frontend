import { DestroyRef, Injectable, inject, signal } from "@angular/core";
import { takeUntilDestroyed } from "@angular/core/rxjs-interop";
import { Subject, filter } from "rxjs";

export type ModalEvent =
    | { type: "account-saved"; id: string }
    | { type: "account-removed"; id: string }
    | { type: "card-paid"; id: string }
    | { type: "purchase-created"; id: string }
    | { type: "purchase-updated"; id: string }
    | { type: "movement-saved"; id: string }
    | { type: "movement-removed"; id: string }
    | { type: "recurring-saved"; id: string }
    | { type: "recurring-removed"; id: string }
    | { type: "recurring-confirmed"; id: string }
    | { type: "group-saved"; id: string }
    | { type: "invitation-saved"; id: string }
    | { type: "expense-saved"; id: string }
    | { type: "settlement-saved"; id: string }
    | { type: "household-debt-saved"; id: string }
    | { type: "personal-debt-saved"; id: string }
    | { type: "loan-saved"; id: string }
    | { type: "investment-saved"; id: string }
    | { type: "budget-saved"; id: string }
    | { type: "contact-saved"; id: string }
    | { type: "contact-debts-collected"; id: string }
    | { type: "contact-collection-failed"; id: string };

export type ModalEventType = ModalEvent["type"];

// El modal se cierra sobre la vista de origen, que sigue montada: este servicio le avisa para que muestre el resultado.
@Injectable({ providedIn: "root" })
export class ModalOutcome {
    private readonly subject = new Subject<ModalEvent>();

    readonly events = this.subject.asObservable();
    readonly last = signal<ModalEvent | null>(null);

    emit(event: ModalEvent): void {
        this.last.set(event);
        this.subject.next(event);
    }
}

export function onModalOutcome<T extends ModalEventType>(
    types: readonly T[],
    handler: (event: Extract<ModalEvent, { type: T }>) => void,
): void {
    inject(ModalOutcome)
        .events.pipe(
            filter((event): event is Extract<ModalEvent, { type: T }> =>
                (types as readonly string[]).includes(event.type),
            ),
            takeUntilDestroyed(inject(DestroyRef)),
        )
        .subscribe(handler);
}
