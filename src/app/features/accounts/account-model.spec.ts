import {
    accountTotals,
    buildCreateBody,
    buildUpdateBody,
    chargedDebt,
    compareAccounts,
    dueBadge,
    EMPTY_FORM,
    formFromAccount,
    groupAccounts,
    hasChanges,
    parseIntegerInRange,
    paymentDeadlineOf,
    sectionFigure,
    sortByName,
    usagePercent,
    type Account,
    type AccountFormValue,
    type OrderableAccount,
    type UrgencyInput,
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

const acc = (id: string, name: string, type: OrderableAccount["type"], debtInCents?: number): OrderableAccount => ({
    id,
    name,
    type,
    ...(debtInCents === undefined ? {} : { debtInCents }),
});
const urgencyOf = (entries: Record<string, UrgencyInput>) => new Map(Object.entries(entries));
const ids = (items: readonly OrderableAccount[]) => items.map((item) => item.id);

const STATE = {
    statementCutOffDate: "2026-12-06",
    statementDueDate: "2026-12-26",
    daysUntilStatementDue: 6,
    statementBalanceInCents: 100_000,
    statementPaidInCents: 0,
    payableInCents: 100_000,
    unbilledInCents: 0,
};

describe("paymentDeadlineOf", () => {
    it.each([
        [
            "vigente y próxima: gana la vigente",
            { currentPaymentDueDate: "2027-01-05", nextPaymentDueDate: "2027-02-05" },
            "2027-01-05",
        ],
        ["solo próxima", { currentPaymentDueDate: null, nextPaymentDueDate: "2027-02-05" }, "2027-02-05"],
        ["ninguna", { currentPaymentDueDate: null, nextPaymentDueDate: null }, null],
        ["sin entrada", undefined, null],
        [
            "estado por pagar: gana la fecha límite del estado",
            { ...STATE, currentPaymentDueDate: "2027-01-05", nextPaymentDueDate: "2027-02-05" },
            "2026-12-26",
        ],
        [
            "estado vencido sin pagar: sigue siendo su fecha límite",
            { ...STATE, statementDueDate: "2026-12-01", currentPaymentDueDate: null, nextPaymentDueDate: "2027-02-05" },
            "2026-12-01",
        ],
        [
            "estado en cero: ya no cuenta y rige la próxima",
            { ...STATE, payableInCents: 0, currentPaymentDueDate: "2026-12-26", nextPaymentDueDate: "2027-01-26" },
            "2027-01-26",
        ],
        [
            "campos null: regla anterior",
            { ...STATE, payableInCents: null, currentPaymentDueDate: "2027-01-05", nextPaymentDueDate: "2027-02-05" },
            "2027-01-05",
        ],
    ])("%s", (_name, input, expected) => {
        expect(paymentDeadlineOf(input)).toBe(expected);
    });
});

const orderAccounts = <T extends OrderableAccount>(items: readonly T[], urgency?: ReadonlyMap<string, UrgencyInput>) =>
    groupAccounts(items, urgency).flatMap((group) => group.accounts);

describe("orderAccounts", () => {
    const MIX = [
        acc("e1", "Efectivo", "CASH"),
        acc("c1", "Visa Oro", "CREDIT"),
        acc("d1", "Nómina BBVA", "DEBIT"),
        acc("c2", "Banorte Platino", "CREDIT"),
        acc("d2", "Ahorro viaje", "DEBIT"),
        acc("c3", "Amex Gold", "CREDIT"),
    ];
    const DUES = urgencyOf({
        c1: { nextPaymentDueDate: "2027-01-09" },
        c2: { currentPaymentDueDate: "2026-12-27", nextPaymentDueDate: "2027-01-27" },
        c3: { nextPaymentDueDate: "2027-01-16" },
    });

    it("tipo en la secuencia Crédito, Débito, Efectivo; crédito por fecha límite; el resto por nombre", () => {
        expect(ids(orderAccounts(MIX, DUES))).toEqual(["c2", "c1", "c3", "d2", "d1", "e1"]);
    });

    it("el estado por pagar va primero y la tarjeta ya pagada (payable 0) después, aunque su fecha sea anterior", () => {
        const dues = urgencyOf({
            pagada: {
                ...STATE,
                payableInCents: 0,
                currentPaymentDueDate: "2026-12-20",
                nextPaymentDueDate: "2027-01-20",
            },
            porPagar: { ...STATE, statementDueDate: "2026-12-26", nextPaymentDueDate: "2027-01-26" },
            vencida: { ...STATE, statementDueDate: "2026-12-05", nextPaymentDueDate: "2027-01-26" },
        });
        const cards = [acc("pagada", "A", "CREDIT"), acc("porPagar", "B", "CREDIT"), acc("vencida", "C", "CREDIT")];
        expect(ids(orderAccounts(cards, dues))).toEqual(["vencida", "porPagar", "pagada"]);
    });

    it("la fecha límite vigente manda sobre la próxima", () => {
        const dues = urgencyOf({
            c1: { currentPaymentDueDate: "2027-03-01", nextPaymentDueDate: "2027-01-01" },
            c3: { nextPaymentDueDate: "2027-02-01" },
        });
        expect(ids(orderAccounts([acc("c1", "A", "CREDIT"), acc("c3", "B", "CREDIT")], dues))).toEqual(["c3", "c1"]);
    });

    it("las tarjetas sin fecha o sin entrada en el mapa van al final de crédito, por nombre", () => {
        const dues = urgencyOf({ c1: { nextPaymentDueDate: "2027-01-09" }, c2: { nextPaymentDueDate: null } });
        const cards = [acc("c3", "Zeta", "CREDIT"), acc("c2", "Beta", "CREDIT"), acc("c1", "Omega", "CREDIT")];
        expect(ids(orderAccounts(cards, dues))).toEqual(["c1", "c2", "c3"]);
    });

    it("misma fecha: desempata por nombre y después por id", () => {
        const dues = urgencyOf({
            a: { nextPaymentDueDate: "2027-01-09" },
            b: { nextPaymentDueDate: "2027-01-09" },
            c: { nextPaymentDueDate: "2027-01-09" },
        });
        const cards = [acc("c", "Visa", "CREDIT"), acc("b", "Visa", "CREDIT"), acc("a", "Amex", "CREDIT")];
        expect(ids(orderAccounts(cards, dues))).toEqual(["a", "b", "c"]);
    });

    it.each(["DEBIT", "CASH"] as const)("el nombre usa es-MX en %s: acentos y Ñ fijados por valor", (type) => {
        const names = ["Zeta", "Ñandú", "Nómina", "Árbol", "ahorro", "Nube", "Ahorro"];
        const items = names.map((name, index) => acc(String(index), name, type));
        expect(orderAccounts(items).map((item) => item.name)).toEqual([
            "ahorro",
            "Ahorro",
            "Árbol",
            "Nómina",
            "Nube",
            "Ñandú",
            "Zeta",
        ]);
    });

    it("sin mapa y sin deuda el crédito se ordena por nombre", () => {
        const cards = [acc("1", "Zeta", "CREDIT"), acc("2", "Alfa", "CREDIT")];
        expect(ids(orderAccounts(cards))).toEqual(["2", "1"]);
    });

    it("sin mapa y con deuda el crédito va por deuda descendente y luego nombre", () => {
        const cards = [
            acc("1", "Zeta", "CREDIT", 100),
            acc("2", "Alfa", "CREDIT", 100),
            acc("3", "Medio", "CREDIT", 900),
            acc("4", "Limpia", "CREDIT", 0),
        ];
        expect(ids(orderAccounts(cards))).toEqual(["3", "2", "1", "4"]);
    });

    it("con un mapa vacío ignora la deuda y ordena por nombre", () => {
        const cards = [acc("1", "Zeta", "CREDIT", 900), acc("2", "Alfa", "CREDIT", 0)];
        expect(ids(orderAccounts(cards, new Map()))).toEqual(["2", "1"]);
    });

    it("la misma entrada en cualquier orden da la misma salida", () => {
        const expected = ids(orderAccounts(MIX, DUES));
        expect(ids(orderAccounts([...MIX].reverse(), DUES))).toEqual(expected);
        expect(ids(orderAccounts([...MIX.slice(3), ...MIX.slice(0, 3)], DUES))).toEqual(expected);
    });

    it("no muta el arreglo de entrada", () => {
        const input = [...MIX];
        orderAccounts(input, DUES);
        expect(input).toEqual(MIX);
    });

    it.each([
        ["vacía", [], []],
        ["una cuenta", [acc("1", "Sola", "CASH")], ["1"]],
    ])("lista %s", (_name, items, expected) => {
        expect(ids(orderAccounts(items))).toEqual(expected);
    });

    it("compareAccounts es antisimétrico en un par de tipos distintos", () => {
        const compare = compareAccounts(DUES);
        const [credit, cash] = [acc("c1", "A", "CREDIT"), acc("e1", "A", "CASH")];
        expect(compare(credit, cash)).toBeLessThan(0);
        expect(compare(cash, credit)).toBeGreaterThan(0);
    });
});

describe("groupAccounts", () => {
    const sequence = (items: ReturnType<typeof groupAccounts>) => items.map((group) => group.type);

    it("agrupa en la secuencia Crédito, Débito, Efectivo con el orden interno", () => {
        const groups = groupAccounts(
            [
                acc("e1", "Efectivo", "CASH"),
                acc("c1", "Visa", "CREDIT"),
                acc("d1", "Zeta", "DEBIT"),
                acc("c2", "Amex", "CREDIT"),
                acc("d2", "Alfa", "DEBIT"),
            ],
            urgencyOf({ c1: { nextPaymentDueDate: "2027-01-01" }, c2: { nextPaymentDueDate: "2027-02-01" } }),
        );
        expect(sequence(groups)).toEqual(["CREDIT", "DEBIT", "CASH"]);
        expect(groups.map((group) => ids(group.accounts))).toEqual([["c1", "c2"], ["d2", "d1"], ["e1"]]);
    });

    it("un tipo sin cuentas no genera grupo", () => {
        expect(sequence(groupAccounts([acc("1", "A", "CASH"), acc("2", "B", "DEBIT")]))).toEqual(["DEBIT", "CASH"]);
    });

    it("un solo grupo con todas las cuentas", () => {
        const groups = groupAccounts([acc("2", "B", "CREDIT"), acc("1", "A", "CREDIT")]);
        expect(groups).toHaveLength(1);
        expect(ids(groups[0]?.accounts ?? [])).toEqual(["1", "2"]);
    });

    it("sin cuentas no hay grupos", () => {
        expect(groupAccounts([])).toEqual([]);
    });

    it("aplanar los grupos equivale a orderAccounts", () => {
        const items = [acc("1", "B", "CASH"), acc("2", "A", "CREDIT"), acc("3", "C", "DEBIT"), acc("4", "A", "CASH")];
        expect(groupAccounts(items).flatMap((group) => group.accounts)).toEqual(orderAccounts(items));
    });

    it("conserva los objetos originales y sus campos extra", () => {
        const original = { ...acc("1", "A", "DEBIT"), extra: 7 };
        expect(groupAccounts([original])[0]?.accounts[0]).toBe(original);
    });
});

describe("dueBadge", () => {
    it.each([
        [
            "pago vigente a 2 días",
            { currentPaymentDueDate: "2027-01-05", daysUntilPaymentDue: 2, daysUntilCutOff: 20 },
            500,
            "Vence en 2 días",
            "warning",
        ],
        [
            "pago vence hoy",
            { currentPaymentDueDate: "2027-01-05", daysUntilPaymentDue: 0, daysUntilCutOff: 20 },
            500,
            "Vence hoy",
            "warning",
        ],
        [
            "pago vigente a 10 días",
            { currentPaymentDueDate: "2027-01-05", daysUntilPaymentDue: 10, daysUntilCutOff: 20 },
            500,
            "Vence en 10 días",
            "neutral",
        ],
        [
            "pago próximo calculado con el corte",
            { nextPaymentDueDate: "2027-02-05", daysUntilCutOff: 5, paymentDueDays: 20 },
            500,
            "Vence en 25 días",
            "neutral",
        ],
        [
            "sin deuda y corte lejano",
            { currentPaymentDueDate: "2027-01-05", daysUntilPaymentDue: 2, daysUntilCutOff: 20 },
            0,
            null,
            null,
        ],
        [
            "sin deuda y corte en 3 días",
            { currentPaymentDueDate: "2027-01-05", daysUntilPaymentDue: 2, daysUntilCutOff: 3 },
            0,
            "Corte en 3 días",
            "warning",
        ],
        ["corte hoy sin fecha límite", { daysUntilCutOff: 0 }, 500, "Corte hoy", "warning"],
        ["corte en 1 día", { daysUntilCutOff: 1 }, 0, "Corte en 1 día", "warning"],
        [
            "pago y corte a 3 días o menos a la vez: solo la insignia de pago",
            { currentPaymentDueDate: "2027-01-05", daysUntilPaymentDue: 2, daysUntilCutOff: 1 },
            500,
            "Vence en 2 días",
            "warning",
        ],
        [
            "pago a 3 días: aún aviso",
            { currentPaymentDueDate: "2027-01-05", daysUntilPaymentDue: 3, daysUntilCutOff: 20 },
            500,
            "Vence en 3 días",
            "warning",
        ],
        [
            "pago a 4 días: ya neutro",
            { currentPaymentDueDate: "2027-01-05", daysUntilPaymentDue: 4, daysUntilCutOff: 20 },
            500,
            "Vence en 4 días",
            "neutral",
        ],
        ["corte en 4 días sin fecha límite", { daysUntilCutOff: 4 }, 500, null, null],
        ["sin datos", {}, 500, null, null],
    ])("%s", (_name, input, debt, text, tone) => {
        const badge = dueBadge(input, debt);
        expect(badge?.text ?? null).toBe(text);
        expect(badge?.tone ?? null).toBe(tone);
        expect(badge === null || badge.icon.length > 0).toBe(true);
    });

    describe("con el estado de cuenta", () => {
        const state = (payable: number, days: number | null) => ({
            payableInCents: payable,
            statementDueDate: "2027-01-05",
            daysUntilStatementDue: days,
            currentPaymentDueDate: "2027-01-05",
            daysUntilPaymentDue: 6,
            daysUntilCutOff: 20,
        });

        it("por pagar: «Vence en N días»", () => {
            expect(dueBadge(state(100, 6), 500)?.text).toBe("Vence en 6 días");
        });

        it("vencido: «Venció hace N días» en tono de error", () => {
            const badge = dueBadge(state(100, -3), 500);
            expect(badge?.text).toBe("Venció hace 3 días");
            expect(badge?.tone).toBe("error");
        });

        it.each([
            [0, "Vence hoy", "warning"],
            [1, "Vence en 1 día", "warning"],
            [3, "Vence en 3 días", "warning"],
            [4, "Vence en 4 días", "neutral"],
        ])("por pagar a %i días: «%s» (%s)", (days, text, tone) => {
            const badge = dueBadge(state(100, days), 500);
            expect(badge?.text).toBe(text);
            expect(badge?.tone).toBe(tone);
        });

        it("vencido ayer: «Venció hace 1 día»", () => {
            expect(dueBadge(state(100, -1), 500)?.text).toBe("Venció hace 1 día");
        });

        it("por pagar sin días del estado: no inventa aviso de pago con la fecha vigente", () => {
            expect(dueBadge(state(100, null), 500)).toBeNull();
        });

        it("por pagar sin días del estado y corte cercano: solo el aviso de corte", () => {
            expect(dueBadge({ ...state(100, null), daysUntilCutOff: 1 }, 500)?.text).toBe("Corte en 1 día");
        });

        it("estado en cero: sin aviso aunque haya deuda cargada y fecha vigente", () => {
            expect(dueBadge(state(0, 6), 90_000)).toBeNull();
        });

        it("estado en cero y corte cercano: solo el aviso de corte", () => {
            expect(dueBadge({ ...state(0, 6), daysUntilCutOff: 2 }, 90_000)?.text).toBe("Corte en 2 días");
        });
    });

    it("sin entrada de cortes no hay insignia", () => {
        expect(dueBadge(undefined, 1000)).toBeNull();
    });
});

describe("accountTotals", () => {
    const debit = (id: string, balanceInCents: number) => ({
        id,
        name: id,
        type: "DEBIT" as const,
        balanceInCents,
        creditLimitInCents: null,
        availableCreditInCents: null,
    });
    const cash = (id: string, balanceInCents: number) => ({ ...debit(id, balanceInCents), type: "CASH" as const });
    const card = (id: string, balanceInCents: number, limit: number | null, available: number | null) => ({
        id,
        name: id,
        type: "CREDIT" as const,
        balanceInCents,
        creditLimitInCents: limit,
        availableCreditInCents: available,
    });

    it("suma la liquidez de débito y efectivo, la deuda cargada y el crédito disponible", () => {
        const totals = accountTotals([
            debit("d1", 1_200_000),
            debit("d2", 2_055_000),
            cash("c1", 80_000),
            card("t1", 200_000, 4_000_000, 3_800_000),
            card("t2", 45_000, 2_000_000, 1_955_000),
        ]);
        expect(totals).toEqual({
            liquidityInCents: 3_335_000,
            chargedDebtInCents: 245_000,
            availableCreditInCents: 5_755_000,
            creditLimitInCents: 6_000_000,
            hasCredit: true,
        });
    });

    it("sin tarjetas no hay crédito y las cifras de tarjeta valen cero", () => {
        const totals = accountTotals([debit("d1", 500), cash("c1", 250)]);
        expect(totals.hasCredit).toBe(false);
        expect(totals.liquidityInCents).toBe(750);
        expect(totals.chargedDebtInCents).toBe(0);
        expect(totals.availableCreditInCents).toBe(0);
    });

    it("un saldo a favor de la tarjeta no resta deuda y un saldo negativo de débito sí resta liquidez", () => {
        const totals = accountTotals([debit("d1", -300), card("t1", -25_000, 4_000_000, 4_025_000)]);
        expect(totals.chargedDebtInCents).toBe(0);
        expect(totals.liquidityInCents).toBe(-300);
    });

    it("los límites y disponibles nulos cuentan como cero", () => {
        const totals = accountTotals([card("t1", 0, null, null)]);
        expect(totals.creditLimitInCents).toBe(0);
        expect(totals.availableCreditInCents).toBe(0);
        expect(totals.hasCredit).toBe(true);
    });

    it("lista vacía: todo en cero", () => {
        expect(accountTotals([])).toEqual({
            liquidityInCents: 0,
            chargedDebtInCents: 0,
            availableCreditInCents: 0,
            creditLimitInCents: 0,
            hasCredit: false,
        });
    });
});

describe("sectionFigure", () => {
    const base = { id: "x", name: "x", availableCreditInCents: null };

    it("crédito: el límite total de la sección", () => {
        const group = {
            type: "CREDIT" as const,
            accounts: [
                { ...base, type: "CREDIT" as const, balanceInCents: 0, creditLimitInCents: 4_000_000 },
                { ...base, id: "y", type: "CREDIT" as const, balanceInCents: 0, creditLimitInCents: 3_000_000 },
            ],
        };
        expect(sectionFigure(group)).toEqual({ kind: "limit", cents: 7_000_000 });
    });

    it("débito y efectivo: el subtotal del saldo, que puede ser negativo", () => {
        const debit = {
            type: "DEBIT" as const,
            accounts: [
                { ...base, type: "DEBIT" as const, balanceInCents: 1_000, creditLimitInCents: null },
                { ...base, id: "y", type: "DEBIT" as const, balanceInCents: -4_000, creditLimitInCents: null },
            ],
        };
        expect(sectionFigure(debit)).toEqual({ kind: "balance", cents: -3_000 });
        const cash = {
            type: "CASH" as const,
            accounts: [{ ...base, type: "CASH" as const, balanceInCents: 80_000, creditLimitInCents: null }],
        };
        expect(sectionFigure(cash)).toEqual({ kind: "balance", cents: 80_000 });
    });

    it("una sección de crédito sin límites declarados suma cero", () => {
        const group = {
            type: "CREDIT" as const,
            accounts: [{ ...base, type: "CREDIT" as const, balanceInCents: 0, creditLimitInCents: null }],
        };
        expect(sectionFigure(group)).toEqual({ kind: "limit", cents: 0 });
    });
});
