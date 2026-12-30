import { computed, inject } from "@angular/core";
import { Categories } from "./categories.service";
import { nameOf, type CategoryScope } from "./category-model";

export const PERSONAL_SCOPE: CategoryScope = { kind: "personal" };

// Una vista o un diálogo pide la lista al abrirse («open»); una fila se conforma con la que haya («row»).
export function injectPersonalCategories(mode: "open" | "row") {
    const categories = inject(Categories);
    if (mode === "open") {
        categories.load(PERSONAL_SCOPE);
    } else {
        categories.ensure(PERSONAL_SCOPE);
    }
    const list = computed(() => categories.state(PERSONAL_SCOPE));
    return {
        list,
        nameOf: (id: string | null): string | null => (id === null ? null : nameOf(list().items, id)),
        refresh: () => categories.refresh(PERSONAL_SCOPE),
    };
}
