import { inject } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { AuthService } from "@app/core/auth";
import { Categories, type CategoriesSnapshot, type CategoryScope } from "@app/core/categories";
import { personalCategories } from "@app/core/categories/categories-testing";

const PERSONAL: CategoriesSnapshot = {
    status: "ready",
    items: personalCategories(),
    limit: 15,
    used: 6,
    error: null,
};

// Las personales ya cargadas en las pruebas que no tratan de ellas; las del hogar siguen yendo por HTTP.
class SilencedCategories extends Categories {
    override state(scope: CategoryScope): CategoriesSnapshot {
        return scope.kind === "personal" ? PERSONAL : super.state(scope);
    }

    override load(scope: CategoryScope): void {
        if (scope.kind !== "personal") {
            super.load(scope);
        }
    }

    override refresh(scope: CategoryScope): Promise<void> {
        return scope.kind === "personal" ? Promise.resolve() : super.refresh(scope);
    }
}

// Muchas pruebas simulan la sesión sin `user()`, que el servicio real necesita: solo tratan lo personal.
const PERSONAL_ONLY = {
    state: () => PERSONAL,
    load: () => undefined,
    ensure: () => undefined,
    refresh: () => Promise.resolve(),
};

export function silenceCategories(): void {
    TestBed.overrideProvider(Categories, {
        useFactory: () =>
            typeof (inject(AuthService) as Partial<AuthService>).user === "function"
                ? new SilencedCategories()
                : PERSONAL_ONLY,
    });
}

// Para las pruebas que sí tratan de las personales: el servicio real, por HTTP.
export function realCategories(): void {
    TestBed.overrideProvider(Categories, { useFactory: () => new Categories() });
}
