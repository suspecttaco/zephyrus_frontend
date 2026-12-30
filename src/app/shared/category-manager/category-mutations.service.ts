import { Injectable, inject } from "@angular/core";
import { ApiError } from "@app/core/api";
import { SingleFlight, type WriteFailure } from "@app/core/api/write-outcome";
import { CategoriesApi, type Category, type CategoryScope } from "@app/core/categories";
import { catchError, map, of, throwError, type Observable } from "rxjs";

export type CategoryConflict =
    | { kind: "name_taken" }
    | { kind: "name_archived"; categoryId: string }
    | { kind: "protected" }
    | { kind: "in_use"; count: number };

export type CategoryOutcome<T> = { kind: "ok"; value: T } | CategoryConflict | WriteFailure;

function conflictOf(error: unknown): CategoryConflict | null {
    if (!(error instanceof ApiError) || error.status !== 409 || error.code !== "conflict") {
        return null;
    }
    const detail = error.details.at(0);
    switch (detail?.reason) {
        case "name_taken":
            return { kind: "name_taken" };
        case "name_archived":
            return { kind: "name_archived", categoryId: detail.categoryId ?? "" };
        case "category_protected":
            return { kind: "protected" };
        case "category_in_use":
            return { kind: "in_use", count: detail.count ?? 0 };
        default:
            return null;
    }
}

@Injectable({ providedIn: "root" })
export class CategoryMutations {
    private readonly api = inject(CategoriesApi);
    private readonly flights = new SingleFlight();

    create(scope: CategoryScope, name: string): Promise<CategoryOutcome<Category>> {
        return this.run(`${scope.kind}:nueva`, () => this.api.create(scope, name));
    }

    rename(scope: CategoryScope, id: string, name: string): Promise<CategoryOutcome<Category>> {
        return this.run(`${scope.kind}:${id}`, () => this.api.rename(scope, id, name));
    }

    remove(scope: CategoryScope, id: string): Promise<CategoryOutcome<undefined>> {
        return this.run(`${scope.kind}:${id}`, () => this.api.remove(scope, id));
    }

    restore(scope: CategoryScope, id: string): Promise<CategoryOutcome<Category>> {
        return this.run(`${scope.kind}:${id}`, () => this.api.restore(scope, id));
    }

    // La clasificación común pierde el motivo del 409, así que se lee antes.
    private async run<T>(key: string, send: () => Observable<T>): Promise<CategoryOutcome<T>> {
        const outcome = await this.flights.run(key, () =>
            send().pipe(
                map((value) => ({ value, conflict: null })),
                catchError((error: unknown) => {
                    const conflict = conflictOf(error);
                    return conflict === null ? throwError(() => error) : of({ value: null, conflict });
                }),
            ),
        );
        if (outcome.kind !== "ok") {
            return outcome;
        }
        const { value, conflict } = outcome.value;
        return conflict ?? { kind: "ok", value: value };
    }
}
