import { Injectable, inject } from "@angular/core";
import { BudgetsApi } from "./budgets-api.service";
import { CategoriesApi } from "./categories-api.service";
import { SingleFlight, type ReportsOutcome } from "./reports-outcome";
import type { Budget, Category, CreateBudgetBody } from "./reports-model";

@Injectable({ providedIn: "root" })
export class BudgetMutations {
    private readonly api = inject(BudgetsApi);
    private readonly flights = new SingleFlight();

    // El hogar viaja en el cuerpo, fijado al abrir el envío: un cambio de hogar a mitad de vuelo no lo toca.
    create(body: CreateBudgetBody): Promise<ReportsOutcome<Budget>> {
        return this.flights.run(`budget:${body.groupId}`, () => this.api.create(body));
    }

    busy(groupId: string): boolean {
        return this.flights.busy(`budget:${groupId}`);
    }
}

@Injectable({ providedIn: "root" })
export class CategoryMutations {
    private readonly api = inject(CategoriesApi);
    private readonly flights = new SingleFlight();

    create(name: string): Promise<ReportsOutcome<Category>> {
        return this.flights.run("category:nuevo", () => this.api.create(name));
    }

    rename(id: string, name: string): Promise<ReportsOutcome<Category>> {
        return this.flights.run(`category:${id}`, () => this.api.rename(id, name));
    }

    remove(id: string): Promise<ReportsOutcome<undefined>> {
        return this.flights.run(`category:${id}`, () => this.api.remove(id));
    }
}
