import type { Category, CategoryList, CategoryScope } from "./category-model";

const API = "/api/v1";

export function categoriesUrl(scope: CategoryScope): string {
    return scope.kind === "personal" ? `${API}/categorias` : `${API}/grupos/${scope.groupId}/categorias`;
}

export function householdCategoryId(index: number): string {
    return `c0000000-0000-4000-8000-00000000000${String(index)}`;
}

export function ownCategoryId(index: number): string {
    return `d0000000-0000-4000-8000-${String(index).padStart(12, "0")}`;
}

export function category(id: string, name: string, patch: Partial<Category> = {}): Category {
    return { id, name, base: false, protected: false, archived: false, ...patch };
}

export const HOUSEHOLD_NAMES = [
    "Alimentos",
    "Renta",
    "Servicios",
    "Transporte",
    "Entretenimiento",
    "Salud",
    "Otros",
] as const;

export function householdCategories(names: readonly string[] = HOUSEHOLD_NAMES): Category[] {
    return names.map((name, index) =>
        category(householdCategoryId(index + 1), name, { base: true, protected: name === "Otros" }),
    );
}

export function categoryList(data: readonly Category[] = householdCategories()): CategoryList {
    return { data: [...data], limit: 15, used: data.filter((item) => !item.archived).length };
}

export function personalCategories(): Category[] {
    return (
        [
            ["GROCERIES", "Supermercado"],
            ["RENT", "Renta"],
            ["TRANSPORT", "Transporte"],
            ["UTILITIES", "Servicios"],
            ["ENTERTAINMENT", "Entretenimiento"],
            ["OTHER", "Otro"],
        ] as const
    ).map(([id, name]) => category(id, name, { base: true, protected: id === "OTHER" }));
}
