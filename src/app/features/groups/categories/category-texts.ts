import type { ValidationMessageSet } from "@app/core/api";

export const CATEGORY_LIMITS = { name: 200, search: 100 } as const;

const NAME_TOO_LONG = "El nombre puede tener hasta 200 caracteres.";

function plural(count: number, one: string, many: string): string {
    return count === 1 ? `1 ${one}` : `${String(count)} ${many}`;
}

export const CATEGORY_TEXTS = {
    region: "Categorías del hogar",
    searchLabel: "Buscar categoría",
    searchPlaceholder: "Buscar por nombre…",
    searchTooLong: "La búsqueda puede tener hasta 100 caracteres.",
    listRegion: "Categorías",
    created: (date: string) => `Alta: ${date}`,
    empty: "No hay categorías que coincidan.",
    emptyMessage: "Prueba con otra búsqueda.",
    clearSearch: "Quitar búsqueda",
    sharedNote: "Las categorías son comunes a todos los hogares.",
    adminOnly: "Solo la administración del sistema gestiona las categorías.",
    total: (count: number) => plural(count, "categoría", "categorías"),
    paginationLabel: "Páginas de categorías",
    rename: "Renombrar",
    remove: "Eliminar",
    nameLabel: "Nombre",
    nameRequired: "Escribe un nombre.",
    nameTooLong: NAME_TOO_LONG,
    createTitle: "Nueva categoría",
    renameTitle: "Renombrar categoría",
    save: "Guardar",
    createdOk: "Categoría creada.",
    renamed: "Categoría renombrada.",
    removed: "Categoría eliminada.",
    duplicate: "Ya existe una categoría con ese nombre.",
    inUse: "No se puede eliminar: la categoría se usa en gastos o en presupuestos.",
    gone: "La categoría ya no existe.",
    noPermission: "Solo la administración del sistema gestiona las categorías.",
    removeTitle: (name: string) => `¿Eliminar «${name}»?`,
    removeMessage: "Solo se pueden eliminar categorías sin gastos ni presupuestos.",
    removeConfirm: "Eliminar",
    newCategory: "Nueva categoría",
    cancel: "Cancelar",
    working: "Procesando…",
    failed: "No pudimos cargar esta información.",
} as const;

export const CATEGORY_MESSAGES: ValidationMessageSet = {
    fields: {
        name: {
            required: CATEGORY_TEXTS.nameRequired,
            min_length: CATEGORY_TEXTS.nameRequired,
            max_length: NAME_TOO_LONG,
        },
    },
    fieldFallbacks: {
        name: CATEGORY_TEXTS.nameRequired,
    },
};
