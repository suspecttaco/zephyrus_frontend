import { ANA_ID, GROUP_ID, LUIS_ID } from "@app/core/groups/group-fixtures";
import type { ShoppingList, ShoppingListItem, ShoppingListItemPage, ShoppingListPage } from "./shopping-model";

export const LIST_ID = "11111111-1111-4111-8111-111111111111";
export const LIST_2_ID = "22222222-2222-4222-8222-222222222222";
export const LIST_3_ID = "33333333-3333-4333-8333-333333333333";
export const ITEM_ID = "44444444-4444-4444-8444-444444444441";
export const ITEM_2_ID = "44444444-4444-4444-8444-444444444442";
export const STRANGER_ID = "99999999-9999-4999-8999-999999999999";

const STAMP = "2026-12-15T12:00:00.000Z";

export function shoppingList(patch: Partial<ShoppingList> = {}): ShoppingList {
    return {
        id: LIST_ID,
        groupId: GROUP_ID,
        name: "Súper de la semana",
        status: "OPEN",
        createdBy: ANA_ID,
        itemCount: 0,
        purchasedCount: 0,
        spentInCents: 0,
        createdAt: STAMP,
        updatedAt: STAMP,
        ...patch,
    };
}

export function threeLists(): ShoppingList[] {
    return [
        shoppingList({ id: LIST_ID, name: "Vacía" }),
        shoppingList({ id: LIST_2_ID, name: "En curso", itemCount: 5, purchasedCount: 2, spentInCents: 123_456 }),
        shoppingList({
            id: LIST_3_ID,
            name: "Terminada",
            status: "PURCHASED",
            createdBy: LUIS_ID,
            itemCount: 5,
            purchasedCount: 5,
            spentInCents: 50_000,
        }),
    ];
}

export function listPage(data: ShoppingList[], patch: Partial<ShoppingListPage> = {}): ShoppingListPage {
    return { data, page: 1, limit: 20, total: data.length, totalPages: data.length === 0 ? 0 : 1, ...patch };
}

export function pendingItem(patch: Partial<ShoppingListItem> = {}): ShoppingListItem {
    return {
        id: ITEM_ID,
        listId: LIST_ID,
        groupId: GROUP_ID,
        name: "Leche",
        quantity: 1,
        estimatedPriceInCents: null,
        status: "PENDING",
        addedBy: ANA_ID,
        purchasedBy: null,
        purchasedPriceInCents: null,
        purchasedAt: null,
        createdAt: STAMP,
        updatedAt: STAMP,
        ...patch,
    };
}

export function purchasedItem(patch: Partial<ShoppingListItem> = {}): ShoppingListItem {
    return pendingItem({
        id: ITEM_2_ID,
        name: "Pan",
        status: "PURCHASED",
        purchasedBy: LUIS_ID,
        purchasedPriceInCents: 4550,
        purchasedAt: "2026-12-15T15:00:00.000Z",
        ...patch,
    });
}

export function itemPage(data: ShoppingListItem[], patch: Partial<ShoppingListItemPage> = {}): ShoppingListItemPage {
    return { data, page: 1, limit: 50, total: data.length, totalPages: data.length === 0 ? 0 : 1, ...patch };
}
