import type { components } from "@app/core/api";

export type Category = components["schemas"]["ScopedCategory"];
export type CategoryList = components["schemas"]["ScopedCategoryList"];

export type CategoryScope = { kind: "personal" } | { kind: "household"; groupId: string };

export type CategoryNames = (id: string) => string | null;

export interface CategoryOption {
    value: string;
    label: string;
}

export const CATEGORY_FIELD_TEXTS = {
    unknown_category: "La categoría ya no existe. Elige otra.",
    category_archived: "Esa categoría está archivada. Elige otra.",
} as const;

// Literal que el servidor envía cuando no resuelve la categoría; nunca se muestra.
export const UNKNOWN_CATEGORY = "Unknown";

export const CATEGORIES_LOAD_ERROR = "No pudimos cargar las categorías.";

export function resolvedName(name: string | null | undefined): string | null {
    const trimmed = name?.trim() ?? "";
    return trimmed === "" || trimmed === UNKNOWN_CATEGORY ? null : trimmed;
}

export function scopeKey(scope: CategoryScope): string {
    return scope.kind === "personal" ? "personal" : `household:${scope.groupId}`;
}

export function archivedLabel(name: string): string {
    return `${name} (archivada)`;
}

export function nameOf(items: readonly Category[], id: string): string | null {
    return items.find((item) => item.id === id)?.name ?? null;
}

export function isArchived(items: readonly Category[], id: string): boolean {
    return items.some((item) => item.id === id && item.archived);
}

// Las activas, más la archivada que el registro que se edita ya tenía.
export function selectOptions(items: readonly Category[], currentId: string | null = null): CategoryOption[] {
    return items
        .filter((item) => !item.archived || item.id === currentId)
        .map((item) => ({ value: item.id, label: item.archived ? archivedLabel(item.name) : item.name }));
}

export function isSelectable(items: readonly Category[], id: string, currentId: string | null = null): boolean {
    return selectOptions(items, currentId).some((option) => option.value === id);
}

export function filterOptions(items: readonly Category[]): CategoryOption[] {
    const active = items.filter((item) => !item.archived);
    const archived = items.filter((item) => item.archived);
    return [
        ...active.map((item) => ({ value: item.id, label: item.name })),
        ...archived.map((item) => ({ value: item.id, label: archivedLabel(item.name) })),
    ];
}

const pending = (status: string) => status === "idle" || status === "loading";

// Las opciones de un selector cuyo valor ya elegido no debe parecer vacío mientras llega la lista.
export function keptOptions(options: CategoryOption[], status: string, value: string | null): CategoryOption[] {
    if (value === null || value === "" || status === "ready" || options.some((option) => option.value === value)) {
        return options;
    }
    return [...options, { value, label: pending(status) ? "Cargando…" : "Categoría elegida" }];
}

// Un filtro de la dirección solo se conoce con la lista: mientras llega, la consulta espera.
export function awaitingCategory(status: string, value: string): boolean {
    return value !== "" && pending(status);
}

export function knownCategory(list: { status: string; items: readonly Category[] }, value: string): string {
    return value !== "" && list.status === "ready" && nameOf(list.items, value) === null ? "" : value;
}

// Sin acentos ni mayúsculas, pero la ñ sigue siendo otra letra, como en el servidor.
function fold(value: string): string {
    return value
        .toLowerCase()
        .normalize("NFD")
        .replace(/(?!n\u0303)([a-z])[\u0300-\u036f]+/g, (_match, letter: string) => letter);
}

export function matches(name: string, query: string): boolean {
    return fold(name).includes(fold(query.trim()));
}

const PERSONAL_CODES: readonly string[] = ["GROCERIES", "RENT", "TRANSPORT", "UTILITIES", "ENTERTAINMENT", "OTHER"];
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Forma admisible de una categoría en la dirección; si existe lo dice la lista.
export function isCategoryKey(value: string): boolean {
    return PERSONAL_CODES.includes(value) || UUID.test(value);
}
