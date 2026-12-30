import { EXPENSE_REJECTION_REASONS, type ExpenseRejectionReason } from "@app/core/api";
import { viewOfRejection, type RejectionContext } from "./expense-rejection-view";

const CTX: RejectionContext = {
    sentUserIds: ["u-ana", "u-luis", "u-rea"],
    totalText: "$1,860.00",
    nameOf: (userId) => `Nombre de ${userId}`,
};

const view = (reason: ExpenseRejectionReason, field: string) => viewOfRejection({ reason, field }, CTX);

describe("viewOfRejection: alta", () => {
    it.each([
        ["split_mismatch", "participants", "La división debe sumar $1,860.00."],
        ["share_below_minimum", "participants", "Cada persona debe recibir al menos $0.01."],
    ] as const)("%s en %s va al editor de división sin refrescar", (reason, field, text) => {
        expect(view(reason, field)).toEqual({ text, target: { kind: "split" }, refresh: null });
    });

    it("unknown_category en categoryId enlaza el select y recarga el catálogo", () => {
        expect(view("unknown_category", "categoryId")).toEqual({
            text: "La categoría ya no existe. Elige otra.",
            target: { kind: "category" },
            refresh: "categories",
        });
    });

    it("category_archived en categoryId enlaza el select y recarga la lista (F69 R16)", () => {
        expect(view("category_archived", "categoryId")).toEqual({
            text: "Esa categoría está archivada. Elige otra.",
            target: { kind: "category" },
            refresh: "categories",
        });
    });

    it("not_a_member en paidBy enlaza al pagador y refresca miembros", () => {
        expect(view("not_a_member", "paidBy")).toEqual({
            text: "Quien pagó ya no pertenece al hogar. Elige a otra persona.",
            target: { kind: "payer" },
            refresh: "members",
        });
    });

    it("not_a_member en participants.<i>.userId apunta a la persona enviada en esa posición", () => {
        expect(view("not_a_member", "participants.1.userId")).toEqual({
            text: "Nombre de u-luis ya no pertenece al hogar.",
            target: { kind: "row", userId: "u-luis" },
            refresh: "members",
        });
        expect(view("not_a_member", "participants[2].userId").target).toEqual({ kind: "row", userId: "u-rea" });
    });

    it("group_deleted en groupId es el aviso del hogar", () => {
        expect(view("group_deleted", "groupId")).toEqual({
            text: "Este hogar ya no existe.",
            target: { kind: "household" },
            refresh: null,
        });
    });

    it("unknown_shopping_list en shoppingListId va al aviso general", () => {
        expect(view("unknown_shopping_list", "shoppingListId")).toEqual({
            text: "La lista de compras ya no existe en este hogar.",
            target: { kind: "general" },
            refresh: null,
        });
    });

    it("split_required en split va al editor", () => {
        expect(view("split_required", "split")).toEqual({
            text: "Si cambias el monto, vuelve a dividir el gasto.",
            target: { kind: "split" },
            refresh: null,
        });
    });
});

describe("viewOfRejection: edición", () => {
    it.each([
        ["split_mismatch", "split", { kind: "split" }],
        ["split_required", "split", { kind: "split" }],
        ["unknown_category", "categoryId", { kind: "category" }],
        ["unknown_shopping_list", "shoppingListId", { kind: "general" }],
        ["not_a_member", "split.0.userId", { kind: "row", userId: "u-ana" }],
        ["not_a_member", "split.2.userId", { kind: "row", userId: "u-rea" }],
    ] as const)("%s en %s", (reason, field, target) => {
        expect(view(reason, field).target).toEqual(target);
    });
});

describe("viewOfRejection: casos límite", () => {
    it.each([
        "participants.9.userId",
        "participants.x.userId",
        "participants.-1.userId",
        "participants.1",
        "split.1.name",
    ])("not_a_member con %s sin fila resoluble cae en el editor con el texto de participantes", (field) => {
        expect(view("not_a_member", field)).toEqual({
            text: "Revisa quién participa en la división.",
            target: { kind: "split" },
            refresh: "members",
        });
    });

    it.each(["", "body", "otro", "amountInCents"])("un campo %j desconocido cae en el aviso general", (field) => {
        const mismatch = view("split_mismatch", field);
        expect(mismatch.target).toEqual({ kind: "general" });
        expect(mismatch.text).toBe("La división debe sumar $1,860.00.");
        expect(view("unknown_category", field).target).toEqual({ kind: "general" });
        expect(view("unknown_category", field).refresh).toBe("categories");
    });

    it.each(EXPENSE_REJECTION_REASONS)("%s siempre trae texto en español sin inglés", (reason) => {
        const result = view(reason, "campo");
        expect(result.text.trim()).not.toBe("");
        expect(result.text).not.toMatch(/\b(The|Every|Changing|does not)\b/);
    });
});
