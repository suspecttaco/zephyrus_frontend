import {
    buildCreateBody,
    buildUpdateBody,
    chargedDebt,
    EMPTY_FORM,
    formFromAccount,
    hasChanges,
    parseIntegerInRange,
    sortByName,
    usagePercent,
    type Account,
    type AccountFormValue,
} from "./account-model";

const CREDIT: Account = {
    id: "a1",
    userId: "u1",
    name: "Tarjeta Oro",
    type: "CREDIT",
    balanceInCents: 1_230_000,
    creditLimitInCents: 4_000_000,
    availableCreditInCents: 2_770_000,
    cutOffDay: 18,
    paymentDueDays: 20,
    cutOffDayPurchaseCycle: "NEXT",
    installmentReservedInCents: 0,
    createdAt: "2026-12-01T00:00:00.000Z",
};

const DEBIT: Account = {
    ...CREDIT,
    name: "Nómina",
    type: "DEBIT",
    creditLimitInCents: null,
    availableCreditInCents: null,
    cutOffDay: null,
    paymentDueDays: null,
    cutOffDayPurchaseCycle: null,
};

const credit = (patch: Partial<AccountFormValue> = {}): AccountFormValue => ({
    ...formFromAccount(CREDIT),
    ...patch,
});

describe("usagePercent", () => {
    it.each([
        [4_000_000, 2_770_000, 31],
        [4_000_000, 4_000_000, 0],
        [4_000_000, 5_000_000, 0],
        [4_000_000, -100, 100],
        [4_000_000, 0, 100],
        [0, 0, 0],
        [null, 100, 0],
        [4_000_000, null, 0],
    ])("límite %j y disponible %j -> %j %%", (limit, available, expected) => {
        expect(usagePercent(limit, available)).toBe(expected);
    });
});

describe("chargedDebt y orden", () => {
    it("la deuda cargada no baja de cero", () => {
        expect(chargedDebt(500)).toBe(500);
        expect(chargedDebt(-500)).toBe(0);
    });

    it("ordena por nombre con reglas es-MX sin alterar el original", () => {
        const items = [{ name: "Zeta" }, { name: "Ángel" }, { name: "ahorro" }, { name: "Banco" }];
        expect(sortByName(items).map((item) => item.name)).toEqual(["ahorro", "Ángel", "Banco", "Zeta"]);
        expect(items[0]?.name).toBe("Zeta");
    });
});

describe("parseIntegerInRange", () => {
    it.each([
        ["1", 1, 31, 1],
        [" 31 ", 1, 31, 31],
        ["0", 1, 31, null],
        ["32", 1, 31, null],
        ["1.5", 1, 31, null],
        ["", 1, 31, null],
        ["-3", 1, 31, null],
        ["29", 1, 28, null],
    ])("%j en %j-%j -> %j", (text, min, max, expected) => {
        expect(parseIntegerInRange(text, min, max)).toBe(expected);
    });
});

describe("formFromAccount", () => {
    it("convierte centavos a pesos con enteros", () => {
        expect(formFromAccount(CREDIT)).toEqual({
            name: "Tarjeta Oro",
            type: "CREDIT",
            limit: "40000.00",
            cutOffDay: "18",
            paymentDueDays: "20",
            purchaseCycle: "NEXT",
        });
    });

    it("una cuenta sin corte deja los campos vacíos", () => {
        expect(formFromAccount(DEBIT)).toMatchObject({
            limit: "",
            cutOffDay: "",
            paymentDueDays: "",
            purchaseCycle: "NEXT",
        });
    });
});

describe("buildCreateBody", () => {
    it("débito y efectivo envían solo nombre y tipo, aunque haya restos de crédito", () => {
        expect(buildCreateBody({ ...EMPTY_FORM, name: "  Nómina  ", limit: "100", cutOffDay: "5" })).toEqual({
            name: "Nómina",
            type: "DEBIT",
        });
        expect(buildCreateBody({ ...EMPTY_FORM, name: "Cartera", type: "CASH", paymentDueDays: "3" })).toEqual({
            name: "Cartera",
            type: "CASH",
        });
    });

    it("crédito envía límite en centavos enteros, corte y ciclo", () => {
        expect(
            buildCreateBody({ ...EMPTY_FORM, name: "Oro", type: "CREDIT", limit: "1,234.50", cutOffDay: "18" }),
        ).toEqual({
            name: "Oro",
            type: "CREDIT",
            creditLimitInCents: 123450,
            cutOffDay: 18,
            cutOffDayPurchaseCycle: "NEXT",
        });
    });

    it("crédito con días para pagar y ciclo que cierra", () => {
        expect(
            buildCreateBody({
                ...EMPTY_FORM,
                name: "Oro",
                type: "CREDIT",
                limit: "500",
                cutOffDay: "1",
                paymentDueDays: "20",
                purchaseCycle: "CLOSING",
            }),
        ).toEqual({
            name: "Oro",
            type: "CREDIT",
            creditLimitInCents: 50000,
            cutOffDay: 1,
            paymentDueDays: 20,
            cutOffDayPurchaseCycle: "CLOSING",
        });
    });
});

describe("buildUpdateBody", () => {
    it("sin cambios solo lleva el nombre", () => {
        expect(buildUpdateBody(credit(), CREDIT)).toEqual({ name: "Tarjeta Oro" });
    });

    it("cambiar solo el nombre -> {name} recortado", () => {
        expect(buildUpdateBody(credit({ name: " Oro Plus " }), CREDIT)).toEqual({ name: "Oro Plus" });
    });

    it("cambiar el límite -> {name, creditLimitInCents}", () => {
        expect(buildUpdateBody(credit({ limit: "50,000" }), CREDIT)).toEqual({
            name: "Tarjeta Oro",
            creditLimitInCents: 5_000_000,
        });
    });

    it("escribir el mismo límite con otro formato no lo cuenta como cambio", () => {
        expect(buildUpdateBody(credit({ limit: "$40,000" }), CREDIT)).toEqual({ name: "Tarjeta Oro" });
    });

    it("vaciar los días para pagar -> null; si ya eran nulos no se envía", () => {
        expect(buildUpdateBody(credit({ paymentDueDays: " " }), CREDIT)).toEqual({
            name: "Tarjeta Oro",
            paymentDueDays: null,
        });
        const without: Account = { ...CREDIT, paymentDueDays: null };
        expect(buildUpdateBody({ ...formFromAccount(without), paymentDueDays: "" }, without)).toEqual({
            name: "Tarjeta Oro",
        });
    });

    it("cambia corte, días y ciclo cuando difieren", () => {
        expect(
            buildUpdateBody(credit({ cutOffDay: "5", paymentDueDays: "10", purchaseCycle: "CLOSING" }), CREDIT),
        ).toEqual({
            name: "Tarjeta Oro",
            cutOffDay: 5,
            paymentDueDays: 10,
            cutOffDayPurchaseCycle: "CLOSING",
        });
    });

    it("débito nunca envía campos de crédito ni tipo", () => {
        expect(buildUpdateBody({ ...formFromAccount(DEBIT), name: "Nueva" }, DEBIT)).toEqual({ name: "Nueva" });
    });
});

describe("hasChanges", () => {
    it("detecta nombre, límite y días, y no el espacio sobrante", () => {
        expect(hasChanges(credit(), CREDIT)).toBe(false);
        expect(hasChanges(credit({ name: "Tarjeta Oro " }), CREDIT)).toBe(false);
        expect(hasChanges(credit({ name: "Otra" }), CREDIT)).toBe(true);
        expect(hasChanges(credit({ limit: "1" }), CREDIT)).toBe(true);
        expect(hasChanges(credit({ paymentDueDays: "" }), CREDIT)).toBe(true);
    });
});
