import type { components } from "@app/core/api";
import type { GlobalRole } from "@app/core/auth";
import { canCreate, type GroupRole } from "@app/core/groups";
import { parseMoney } from "@app/shared";
import { SHOPPING_LIMITS, SHOPPING_TEXTS } from "./shopping-texts";

export type ShoppingList = components["schemas"]["ShoppingList"];
export type ShoppingListPage = components["schemas"]["ShoppingListPage"];
export type ShoppingListItem = components["schemas"]["ShoppingListItem"];
export type ShoppingListItemPage = components["schemas"]["ShoppingListItemPage"];
export type ShoppingListStatus = components["schemas"]["ShoppingListStatus"];
export type ItemStatus = ShoppingListItem["status"];
export type AddItemBody = components["schemas"]["CreateShoppingListItemRequest"];

export interface StatusMeta {
    label: string;
    icon: string;
    tone: "info" | "success" | "neutral";
}

export const LIST_STATUS_META = {
    OPEN: { label: "Abierta", icon: "radio_button_unchecked", tone: "info" },
    PURCHASED: { label: "Comprada", icon: "check_circle", tone: "success" },
    CANCELLED: { label: "Cancelada", icon: "cancel", tone: "neutral" },
} as const satisfies Record<ShoppingListStatus, StatusMeta>;

export const ITEM_STATUS_LABELS = {
    PENDING: "Pendiente",
    PURCHASED: "Comprado",
} as const satisfies Record<ItemStatus, string>;

const UNKNOWN_META: StatusMeta = { label: SHOPPING_TEXTS.unknownState, icon: "help", tone: "neutral" };

export function metaOfListStatus(status: string): StatusMeta {
    return Object.hasOwn(LIST_STATUS_META, status) ? LIST_STATUS_META[status as ShoppingListStatus] : UNKNOWN_META;
}

export function labelOfItemStatus(status: string): string {
    return Object.hasOwn(ITEM_STATUS_LABELS, status)
        ? ITEM_STATUS_LABELS[status as ItemStatus]
        : SHOPPING_TEXTS.unknownState;
}

// Sale del permiso de escritura propia del servidor: administración global, o rol global de miembro o más con rol de grupo que escribe.
export function canContribute(globalRole: GlobalRole | null, groupRole: GroupRole | null): boolean {
    if (globalRole === null) {
        return false;
    }
    if (globalRole === "HOUSEHOLD_ADMIN") {
        return true;
    }
    return canCreate(globalRole) && (groupRole === "GROUP_ADMIN" || groupRole === "MEMBER");
}

export function validateName(name: string): "required" | "tooLong" | null {
    const trimmed = name.trim();
    if (trimmed === "") {
        return "required";
    }
    return trimmed.length > SHOPPING_LIMITS.name ? "tooLong" : null;
}

export function validateQuantity(quantity: number): boolean {
    return (
        Number.isInteger(quantity) && quantity >= SHOPPING_LIMITS.minQuantity && quantity <= SHOPPING_LIMITS.maxQuantity
    );
}

// Pesos tecleados a centavos enteros sin aritmética flotante; vacío, cero, negativo o ilegible dan null.
export function toCents(text: string): number | null {
    return parseMoney(text);
}

export interface ItemDraft {
    name: string;
    quantity: number;
    estimate: string;
}

export interface ItemErrors {
    name?: string;
    quantity?: string;
    estimate?: string;
}

const FORM = SHOPPING_TEXTS.itemForm;

export function validateItemForm(draft: ItemDraft): ItemErrors {
    const errors: ItemErrors = {};
    const name = validateName(draft.name);
    if (name !== null) {
        errors.name = name === "required" ? FORM.nameRequired : FORM.nameTooLong;
    }
    if (!validateQuantity(draft.quantity)) {
        errors.quantity = FORM.quantityInvalid;
    }
    if (draft.estimate.trim() !== "" && toCents(draft.estimate) === null) {
        errors.estimate = FORM.estimateInvalid;
    }
    return errors;
}

export function buildItemBody(draft: ItemDraft): AddItemBody | null {
    if (Object.keys(validateItemForm(draft)).length > 0) {
        return null;
    }
    const estimate = draft.estimate.trim() === "" ? null : toCents(draft.estimate);
    return {
        name: draft.name.trim(),
        quantity: draft.quantity,
        ...(estimate === null ? {} : { estimatedPriceInCents: estimate }),
    };
}

export function validatePurchase(text: string): string | null {
    return toCents(text) === null ? SHOPPING_TEXTS.purchase.priceInvalid : null;
}

export function validateListName(name: string): string | null {
    const problem = validateName(name);
    if (problem === null) {
        return null;
    }
    return problem === "required" ? SHOPPING_TEXTS.newList.nameRequired : SHOPPING_TEXTS.newList.nameTooLong;
}

// Solo para dibujar la barra: el avance que se lee es el de los conteos del servidor.
export function barValue(list: Pick<ShoppingList, "itemCount" | "purchasedCount">): number {
    return list.itemCount === 0 ? 0 : (list.purchasedCount * 100) / list.itemCount;
}
