import { Injectable, inject } from "@angular/core";
import { BudgetsApi } from "./budgets-api.service";
import { SingleFlight, type WriteOutcome } from "@app/core/api/write-outcome";
import type { Budget, CreateBudgetBody } from "./reports-model";

@Injectable({ providedIn: "root" })
export class BudgetMutations {
    private readonly api = inject(BudgetsApi);
    private readonly flights = new SingleFlight();

    // El hogar viaja en el cuerpo, fijado al abrir el envío: un cambio de hogar a mitad de vuelo no lo toca.
    create(body: CreateBudgetBody): Promise<WriteOutcome<Budget>> {
        return this.flights.run(`budget:${body.groupId}`, () => this.api.create(body));
    }

    busy(groupId: string): boolean {
        return this.flights.busy(`budget:${groupId}`);
    }
}
