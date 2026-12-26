import { Injectable, inject } from "@angular/core";
import { SingleFlight, type WriteOutcome } from "@app/core/api/write-outcome";
import { CategoriesApi } from "./categories-api.service";
import type { Category } from "./category-model";

@Injectable({ providedIn: "root" })
export class CategoryMutations {
    private readonly api = inject(CategoriesApi);
    private readonly flights = new SingleFlight();

    create(name: string): Promise<WriteOutcome<Category>> {
        return this.flights.run("category:nuevo", () => this.api.create(name));
    }

    rename(id: string, name: string): Promise<WriteOutcome<Category>> {
        return this.flights.run(`category:${id}`, () => this.api.rename(id, name));
    }

    remove(id: string): Promise<WriteOutcome<undefined>> {
        return this.flights.run(`category:${id}`, () => this.api.remove(id));
    }
}
