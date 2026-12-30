import type { ValidationMessageSet } from "@app/core/api";
import type { CategoryScope } from "@app/core/categories";

export const CATEGORY_NAME_LIMIT = 40;

const NAME_TOO_LONG = "El nombre puede tener hasta 40 caracteres.";

function plural(count: number, one: string, many: string): string {
    return count === 1 ? `1 ${one}` : `${String(count)} ${many}`;
}

export const CATEGORY_TEXTS = {
    searchLabel: "Buscar categoría",
    searchPlaceholder: "Buscar por nombre…",
    listRegion: "Categorías",
    empty: "No hay categorías que coincidan.",
    emptyMessage: "Prueba con otra búsqueda.",
    clearSearch: "Quitar búsqueda",
    total: (count: number) => plural(count, "categoría", "categorías"),
    archived: (count: number) => `Archivadas (${String(count)})`,
    rename: "Renombrar",
    remove: "Quitar",
    restore: "Restaurar",
    restoreNamed: (name: string) => `Restaurar «${name}»`,
    nameLabel: "Nombre",
    nameRequired: "Escribe un nombre.",
    nameTooLong: NAME_TOO_LONG,
    createTitle: "Nueva categoría",
    renameTitle: "Renombrar categoría",
    save: "Guardar",
    createdOk: "Categoría creada.",
    renamed: "Categoría renombrada.",
    removed: "Categoría quitada.",
    restored: "Categoría restaurada.",
    nameTaken: "Ya existe una categoría con ese nombre.",
    nameArchived: "Hay una categoría archivada con ese nombre.",
    protected: "Esta categoría no se puede quitar.",
    inUse: (scope: CategoryScope["kind"], count: number) =>
        scope === "household"
            ? `No se puede quitar: la usa${count === 1 ? "" : "n"} ${plural(count, "presupuesto vigente o futuro", "presupuestos vigentes o futuros")}.`
            : `No se puede quitar: la usa${count === 1 ? "" : "n"} ${plural(count, "pago recurrente o compra a plazos activa", "pagos recurrentes o compras a plazos activos")}.`,
    gone: "La categoría ya no existe.",
    noPermission: "No tienes permiso para cambiar estas categorías.",
    removeTitle: (name: string) => `¿Quitar «${name}»?`,
    removeMessage: "Si ya se usó quedará archivada y el historial conservará su nombre; si no, se borra.",
    removeConfirm: "Quitar",
    newCategory: "Nueva categoría",
    cancel: "Cancelar",
    working: "Procesando…",
    failed: "No pudimos guardar los cambios. Inténtalo de nuevo.",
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
