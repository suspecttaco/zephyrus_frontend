import { Component } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { ModalOutcome, onModalOutcome, type ModalEvent } from "./modal-outcome.service";

const seen: ModalEvent[] = [];

@Component({ template: "" })
class ListenerComponent {
    constructor() {
        onModalOutcome(["account-saved", "card-paid"], (event) => seen.push(event));
    }
}

describe("ModalOutcome", () => {
    beforeEach(() => {
        seen.length = 0;
    });

    it("emite el último evento en la señal y a los suscriptores", () => {
        const outcome = TestBed.inject(ModalOutcome);
        const received: ModalEvent[] = [];
        outcome.events.subscribe((event) => received.push(event));
        outcome.emit({ type: "purchase-created", id: "p1" });
        expect(outcome.last()).toEqual({ type: "purchase-created", id: "p1" });
        expect(received).toEqual([{ type: "purchase-created", id: "p1" }]);
    });

    it("onModalOutcome solo entrega los tipos pedidos", () => {
        TestBed.createComponent(ListenerComponent);
        const outcome = TestBed.inject(ModalOutcome);
        outcome.emit({ type: "account-saved", id: "a" });
        outcome.emit({ type: "account-removed", id: "b" });
        outcome.emit({ type: "card-paid", id: "c" });
        outcome.emit({ type: "movement-saved", id: "m" });
        expect(seen).toEqual([
            { type: "account-saved", id: "a" },
            { type: "card-paid", id: "c" },
        ]);
    });

    it("los eventos de movimiento llegan a quien los pide y no a quien pide solo los de cuenta", () => {
        const received: ModalEvent[] = [];
        TestBed.runInInjectionContext(() => {
            onModalOutcome(["movement-saved", "movement-removed"], (event) => received.push(event));
        });
        const outcome = TestBed.inject(ModalOutcome);
        outcome.emit({ type: "account-saved", id: "a" });
        outcome.emit({ type: "movement-saved", id: "m1" });
        outcome.emit({ type: "movement-removed", id: "m2" });
        expect(received).toEqual([
            { type: "movement-saved", id: "m1" },
            { type: "movement-removed", id: "m2" },
        ]);
    });

    it("los eventos de pago recurrente llegan a quien los pide y no a quien pide solo los de movimiento", () => {
        const recurring: ModalEvent[] = [];
        const movements: ModalEvent[] = [];
        TestBed.runInInjectionContext(() => {
            onModalOutcome(["recurring-saved", "recurring-removed", "recurring-confirmed"], (event) =>
                recurring.push(event),
            );
            onModalOutcome(["movement-saved"], (event) => movements.push(event));
        });
        const outcome = TestBed.inject(ModalOutcome);
        outcome.emit({ type: "recurring-saved", id: "p1" });
        outcome.emit({ type: "recurring-removed", id: "p2" });
        outcome.emit({ type: "recurring-confirmed", id: "p3" });
        outcome.emit({ type: "movement-saved", id: "m1" });
        expect(recurring.map((event) => event.type)).toEqual([
            "recurring-saved",
            "recurring-removed",
            "recurring-confirmed",
        ]);
        expect(movements).toEqual([{ type: "movement-saved", id: "m1" }]);
    });

    it("los eventos de grupo, miembro y gasto llegan solo a quien los pide", () => {
        const household: ModalEvent[] = [];
        const accounts: ModalEvent[] = [];
        TestBed.runInInjectionContext(() => {
            onModalOutcome(["group-saved", "invitation-saved", "expense-saved"], (event) => household.push(event));
            onModalOutcome(["account-saved"], (event) => accounts.push(event));
        });
        const outcome = TestBed.inject(ModalOutcome);
        outcome.emit({ type: "group-saved", id: "g1" });
        outcome.emit({ type: "invitation-saved", id: "g1" });
        outcome.emit({ type: "expense-saved", id: "e1" });
        outcome.emit({ type: "movement-saved", id: "m1" });
        expect(household).toEqual([
            { type: "group-saved", id: "g1" },
            { type: "invitation-saved", id: "g1" },
            { type: "expense-saved", id: "e1" },
        ]);
        expect(accounts).toEqual([]);
    });

    it("al destruir el componente deja de escuchar", () => {
        const fixture = TestBed.createComponent(ListenerComponent);
        fixture.destroy();
        TestBed.inject(ModalOutcome).emit({ type: "account-saved", id: "a" });
        expect(seen).toEqual([]);
    });

    it.each(["settlement-saved", "household-debt-saved", "personal-debt-saved", "contact-saved"] as const)(
        "emite %s con el identificador de lo guardado",
        (type) => {
            const outcome = TestBed.inject(ModalOutcome);
            outcome.emit({ type, id: "n1" });
            expect(outcome.last()).toEqual({ type, id: "n1" });
        },
    );
});
