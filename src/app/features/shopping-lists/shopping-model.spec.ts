import type { GlobalRole } from "@app/core/auth";
import type { GroupRole } from "@app/core/groups";
import {
    barValue,
    buildItemBody,
    canContribute,
    ITEM_STATUS_LABELS,
    labelOfItemStatus,
    LIST_STATUS_META,
    metaOfListStatus,
    toCents,
    validateItemForm,
    validateListName,
    validateName,
    validatePurchase,
    validateQuantity,
} from "./shopping-model";
import { shoppingList } from "./shopping-fixtures";

describe("shopping-model: etiquetas (R11)", () => {
    it.each([
        ["OPEN", "Abierta", "radio_button_unchecked"],
        ["PURCHASED", "Comprada", "check_circle"],
        ["CANCELLED", "Cancelada", "cancel"],
    ] as const)("la lista %s se muestra con texto «%s» e icono %s", (status, label, icon) => {
        expect(LIST_STATUS_META[status].label).toBe(label);
        expect(metaOfListStatus(status)).toMatchObject({ label, icon });
    });

    it("las etiquetas de ítem son exhaustivas y un valor desconocido no rompe", () => {
        expect(Object.keys(ITEM_STATUS_LABELS).sort()).toEqual(["PENDING", "PURCHASED"]);
        expect(labelOfItemStatus("PENDING")).toBe("Pendiente");
        expect(labelOfItemStatus("PURCHASED")).toBe("Comprado");
        expect(labelOfItemStatus("ARCHIVED")).toBe("Estado desconocido");
        expect(metaOfListStatus("ARCHIVED").label).toBe("Estado desconocido");
        expect(metaOfListStatus("toString").label).toBe("Estado desconocido");
    });
});

describe("shopping-model: canContribute (R9)", () => {
    const globals: GlobalRole[] = ["READER", "MEMBER", "HOUSEHOLD_ADMIN"];
    const groups: (GroupRole | null)[] = ["GROUP_ADMIN", "MEMBER", "READER", null];
    const expected: Record<string, boolean> = {
        HOUSEHOLD_ADMIN: true,
        "MEMBER:GROUP_ADMIN": true,
        "MEMBER:MEMBER": true,
        "MEMBER:READER": false,
        "MEMBER:null": false,
        "READER:GROUP_ADMIN": false,
        "READER:MEMBER": false,
        "READER:READER": false,
        "READER:null": false,
    };

    it.each(globals.flatMap((global) => groups.map((group) => [global, group] as const)))(
        "rol global %s con rol de grupo %s",
        (global, group) => {
            const key = global === "HOUSEHOLD_ADMIN" ? global : `${global}:${String(group)}`;
            expect(canContribute(global, group)).toBe(expected[key]);
        },
    );

    it("sin rol global nadie escribe", () => {
        expect(canContribute(null, "GROUP_ADMIN")).toBe(false);
    });
});

describe("shopping-model: validadores y centavos (R4, R6, R7)", () => {
    it.each([
        ["", "required"],
        ["   ", "required"],
        ["a", null],
        ["  Leche  ", null],
        ["x".repeat(120), null],
        ["x".repeat(121), "tooLong"],
        [`  ${"x".repeat(120)}  `, null],
    ] as const)("nombre %j → %s", (name, expected) => {
        expect(validateName(name)).toBe(expected);
    });

    it.each([
        [0, false],
        [1, true],
        [9999, true],
        [10000, false],
        [1.5, false],
        [-1, false],
    ] as const)("cantidad %s → %s", (quantity, ok) => {
        expect(validateQuantity(quantity)).toBe(ok);
    });

    it.each([
        ["45.90", 4590],
        ["0.01", 1],
        ["1650.00", 165000],
        ["$1,234.56", 123456],
        ["0", null],
        ["0.00", null],
        ["-5", null],
        ["", null],
        ["abc", null],
        ["1.234", null],
    ] as const)("%j → %s centavos enteros", (text, cents) => {
        expect(toCents(text)).toBe(cents);
    });

    it("el precio de compra exige mayor a cero", () => {
        expect(validatePurchase("")).toContain("mayor a $0.00");
        expect(validatePurchase("0")).not.toBeNull();
        expect(validatePurchase("0.01")).toBeNull();
    });

    it("el nombre de la lista tiene mensajes propios", () => {
        expect(validateListName("")).toBe("Escribe un nombre.");
        expect(validateListName("x".repeat(121))).toBe("El nombre puede tener hasta 120 caracteres.");
        expect(validateListName("Súper")).toBeNull();
    });

    it("el formulario de producto reporta cada campo", () => {
        expect(validateItemForm({ name: "", quantity: 0, estimate: "0" })).toEqual({
            name: "Escribe un nombre.",
            quantity: "La cantidad debe ser un entero de 1 a 9999.",
            estimate: "Escribe un precio válido, mayor a $0.00, o déjalo vacío.",
        });
        expect(validateItemForm({ name: "Leche", quantity: 1, estimate: "" })).toEqual({});
    });

    it("el cuerpo omite el estimado vacío y manda centavos enteros", () => {
        expect(buildItemBody({ name: "  Pan ", quantity: 1, estimate: "" })).toEqual({ name: "Pan", quantity: 1 });
        expect(buildItemBody({ name: "Leche", quantity: 2, estimate: "45.90" })).toEqual({
            name: "Leche",
            quantity: 2,
            estimatedPriceInCents: 4590,
        });
        expect(buildItemBody({ name: "", quantity: 1, estimate: "" })).toBeNull();
    });

    it("la barra es solo una proporción visual con 0 de 0 vacío", () => {
        expect(barValue(shoppingList({ itemCount: 0, purchasedCount: 0 }))).toBe(0);
        expect(barValue(shoppingList({ itemCount: 5, purchasedCount: 2 }))).toBe(40);
        expect(barValue(shoppingList({ itemCount: 5, purchasedCount: 5 }))).toBe(100);
    });
});
