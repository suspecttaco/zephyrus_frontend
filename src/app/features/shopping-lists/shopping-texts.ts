import type { ValidationMessageSet } from "@app/core/api";
import { formatMoney } from "@app/shared";

export const SHOPPING_LIMITS = { name: 120, minQuantity: 1, maxQuantity: 9999, listPage: 20, itemPage: 50 } as const;

const NAME_REQUIRED = "Escribe un nombre.";
const NAME_TOO_LONG = "El nombre puede tener hasta 120 caracteres.";
const QUANTITY_INVALID = "La cantidad debe ser un entero de 1 a 9999.";
const estimateInvalid = () => `Escribe un precio válido, mayor a ${formatMoney(0)}, o déjalo vacío.`;
const priceInvalid = () => `Escribe el total pagado, mayor a ${formatMoney(0)}.`;

function plural(count: number, one: string, many: string): string {
    return count === 1 ? `1 ${one}` : `${String(count)} ${many}`;
}

export const SHOPPING_TEXTS = {
    routeTitles: { lists: "Listas compartidas · Zephyrus", detail: "Lista · Zephyrus" },
    title: "Listas compartidas",
    help: "Los productos que el hogar necesita comprar; cualquiera que escriba en el hogar los agrega y los marca.",
    household: (name: string) => `Hogar: ${name}`,
    kicker: (name: string) => `Hogar · ${name}`,
    kickerFallback: "Hogar",
    shellTitle: "Listas compartidas",
    backToHome: "Volver a hogar",
    householdFallback: "Hogar",
    you: "Tú",
    refresh: "Actualizar",
    refreshHelp: "Otras personas pueden haber agregado productos; actualiza para verlos",
    updatedAt: (time: string) => `Actualizado a las ${time}`,
    retry: "Reintentar",
    cancel: "Cancelar",
    working: "Procesando…",
    noHouseTitle: "Aún no perteneces a ningún hogar",
    noHouseMessage: "Crea un hogar o pide que te agreguen a uno para ver sus listas.",
    goToGroup: "Crear un hogar",
    unknownState: "Estado desconocido",

    notes: {
        readOnly: "Solo lectura: tu rol en este hogar no permite agregar ni marcar productos.",
        rolePending: "Cargando tu rol…",
        roleFailed: "No se pudo comprobar tu rol; actualiza para escribir.",
        limits: "Las listas y los productos no se editan ni se eliminan, y una compra no se deshace.",
        notOpen: "Esta lista ya no está abierta; no admite productos nuevos ni compras.",
    },

    index: {
        filtersRegion: "Filtros de listas",
        statusLabel: "Filtrar listas por estado",
        listRegion: "Listas del hogar",
        newList: "Nueva lista",
        createFirst: "Crear la primera",
        emptyTitle: "Este hogar aún no tiene listas.",
        emptyMessage: "Una lista reúne lo que hay que comprar y quién lo compró.",
        emptyFilteredTitle: "Ninguna lista coincide con este filtro.",
        emptyFilteredMessage: "Prueba con otro estado.",
        clearFilter: "Ver todas",
        noItems: "Sin productos aún",
        progress: (purchased: number, total: number) =>
            `${String(purchased)} de ${String(total)} ${total === 1 ? "comprado" : "comprados"}`,
        spent: (amount: string) => `Gastado ${amount}`,
        createdBy: (name: string) => `Creada por ${name}`,
        open: (name: string) => `Abrir lista ${name}`,
        statusOptions: { todas: "Todas", OPEN: "Abiertas", PURCHASED: "Compradas", CANCELLED: "Canceladas" },
    },

    detail: {
        untitled: "Lista",
        back: "Volver a las listas",
        itemsLabel: "Filtrar productos",
        itemsRegion: "Productos de la lista",
        viewOptions: { todos: "Todos", pendientes: "Pendientes", comprados: "Comprados" },
        emptyPending: "No hay productos pendientes.",
        emptyPurchased: "Aún no se compra nada.",
        emptyAll: "Esta lista está vacía.",
        emptyPendingMessage: "Todo lo de la lista ya se compró.",
        emptyPurchasedMessage: "Los productos aparecen aquí cuando alguien registra su compra.",
        emptyAllMessage: "Agrega lo que el hogar necesita comprar.",
        addFirst: "Agrega el primero",
        accessLost: "No tienes acceso a esta lista.",
        accessLostMessage: "Puede que ya no exista o que pertenezca a otro hogar.",
        backToLists: "Ver listas",
        progress: (purchased: number, total: number) =>
            `${String(purchased)} de ${String(total)} ${total === 1 ? "comprado" : "comprados"}`,
        listProgressLabel: "Avance de la lista",
        spent: (amount: string) => `Gastado ${amount}`,
        noItemsYet: "Sin productos aún",
        quantity: (count: number) => `× ${String(count)}`,
        estimate: (amount: string) => `Estimado ${amount}`,
        addedBy: (name: string) => `Agregó ${name}`,
        purchasedBy: (name: string) => `Comprado por ${name}`,
        definitive: "Compra definitiva",
        markPurchased: (name: string) => `Marcar comprado: ${name}`,
        buy: "Marcar comprado",
        status: "Resumen de la lista",
        itemsCount: (count: number) => plural(count, "producto", "productos"),
    },

    itemForm: {
        title: "Nuevo producto",
        name: "Producto",
        quantity: "Cantidad",
        decrement: "Disminuir cantidad",
        increment: "Aumentar cantidad",
        estimate: "Precio estimado",
        estimateHint: "El precio estimado es opcional.",
        namePlaceholder: "Ej. Tortillas, manzanas...",
        submit: "Agregar",
        added: "Producto agregado.",
        nameRequired: NAME_REQUIRED,
        nameTooLong: NAME_TOO_LONG,
        quantityInvalid: QUANTITY_INVALID,
        get estimateInvalid() {
            return estimateInvalid();
        },
    },

    purchase: {
        title: (name: string) => `Registrar compra de ${name}`,
        price: "Total pagado",
        priceHelp: (quantity: number) =>
            `El total por el producto completo (${plural(quantity, "unidad", "unidades")}), no por pieza.`,
        estimateHint: (amount: string) => `Estimado: ${amount}`,
        definitive: "La compra es definitiva: no se puede deshacer ni editar.",
        noExpense: "Esto solo anota lo que se gastó; para repartirlo, registra el gasto en Gastos del grupo.",
        expensesLink: "Gastos del grupo",
        submit: "Registrar compra",
        get priceInvalid() {
            return priceInvalid();
        },
        done: (name: string, price: string) => `Compra registrada: ${name}, ${price}.`,
    },

    newList: {
        title: "Nueva lista",
        name: "Nombre",
        submit: "Crear",
        immutable: "Una lista no se puede renombrar ni eliminar después.",
        created: "Lista creada.",
        nameRequired: NAME_REQUIRED,
        nameTooLong: NAME_TOO_LONG,
    },

    errors: {
        generic: "No se pudo completar la operación. Inténtalo de nuevo.",
        createListForbidden: "No tienes permiso para crear listas en este hogar.",
        createListUnconfirmed: "No se pudo confirmar. Revisa tus listas antes de intentar de nuevo.",
        viewLists: "Ver listas",
        itemClosed: "Esta lista ya no está abierta.",
        itemForbidden: "No tienes permiso para agregar productos.",
        listGone: "La lista ya no existe.",
        itemUnconfirmed: "No se pudo confirmar si se agregó. Revisa la lista.",
        buyConflict: "Ese producto ya estaba comprado o la lista ya no está abierta.",
        buyMissing: "Ese producto ya no está en la lista.",
        buyForbidden: "No tienes permiso para marcar compras.",
        buyUnconfirmed: "No se pudo confirmar la compra. Revisa la lista antes de intentar de nuevo.",
        buyRegistered: "La compra sí se registró.",
    },
} as const;

export const SHOPPING_MESSAGES: ValidationMessageSet = {
    fields: {
        name: {
            required: NAME_REQUIRED,
            min_length: NAME_REQUIRED,
            max_length: NAME_TOO_LONG,
        },
        quantity: {
            required: QUANTITY_INVALID,
            invalid_type: QUANTITY_INVALID,
            invalid_value: QUANTITY_INVALID,
            min_value: QUANTITY_INVALID,
            max_value: QUANTITY_INVALID,
        },
        estimatedPriceInCents: {
            invalid_type: estimateInvalid,
            invalid_value: estimateInvalid,
            min_value: estimateInvalid,
        },
        priceInCents: {
            required: priceInvalid,
            invalid_type: priceInvalid,
            invalid_value: priceInvalid,
            min_value: priceInvalid,
        },
    },
    fieldFallbacks: {
        name: NAME_REQUIRED,
        quantity: QUANTITY_INVALID,
        get estimatedPriceInCents() {
            return estimateInvalid();
        },
        get priceInCents() {
            return priceInvalid();
        },
    },
};
