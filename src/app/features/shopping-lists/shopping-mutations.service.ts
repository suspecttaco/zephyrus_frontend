import { Injectable, inject, signal } from "@angular/core";
import { ShoppingApi } from "./shopping-api.service";
import type { AddItemBody, ShoppingList, ShoppingListItem } from "./shopping-model";
import { SingleFlight, type ShoppingOutcome } from "./shopping-outcome";

@Injectable({ providedIn: "root" })
export class ShoppingMutations {
    private readonly api = inject(ShoppingApi);
    private readonly flights = new SingleFlight();
    private readonly handoff = signal<string | null>(null);

    // La lista recién creada pide enfocar el formulario de productos al abrirse.
    readonly createdListId = this.handoff.asReadonly();

    // El hogar viaja fijado al abrir el envío: un cambio de hogar a mitad de vuelo no lo toca.
    createList(groupId: string, name: string): Promise<ShoppingOutcome<ShoppingList>> {
        return this.flights.run(`list:${groupId}`, () => this.api.createList(groupId, name));
    }

    addItem(listId: string, body: AddItemBody): Promise<ShoppingOutcome<ShoppingListItem>> {
        return this.flights.run(`item:${listId}`, () => this.api.addItem(listId, body));
    }

    purchase(listId: string, itemId: string, priceInCents: number): Promise<ShoppingOutcome<ShoppingListItem>> {
        return this.flights.run(`buy:${itemId}`, () => this.api.purchase(listId, itemId, priceInCents));
    }

    busy(key: string): boolean {
        return this.flights.busy(key);
    }

    markCreated(listId: string): void {
        this.handoff.set(listId);
    }

    consumeCreated(listId: string): boolean {
        if (this.handoff() !== listId) {
            return false;
        }
        this.handoff.set(null);
        return true;
    }
}
