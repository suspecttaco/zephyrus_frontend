import type { Category, CategoryPage } from "./category-model";

export const CATEGORIES_URL = "/api/v1/categoriagastos";

export function category(id: string, name: string): Category {
    return { id, name, createdAt: "2026-12-01T00:00:00.000Z", updatedAt: "2026-12-01T00:00:00.000Z" };
}

export function categoryPage(names: readonly string[], patch: Partial<Omit<CategoryPage, "data">> = {}): CategoryPage {
    const data = names.map((name, index) => category(`c0000000-0000-4000-8000-00000000000${String(index + 1)}`, name));
    return { data, page: 1, limit: 20, total: data.length, totalPages: 1, ...patch };
}
