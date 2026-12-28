import { ANA_ID, GROUP_ID, LUIS_ID, REA_ID } from "@app/core/groups/group-fixtures";
import type { GlobalRole } from "@app/core/auth";
import type { GroupRole } from "@app/core/groups";
import { expense } from "./expense-fixtures";
import {
    buildExpenseBody,
    buildUpdateExpenseBody,
    canChoosePayer,
    canManageExpense,
    canRegisterExpense,
    categoryLabel,
    myShareOf,
    payerLine,
    toExpenseFormValue,
    toSplitState,
    type ExpenseFormValue,
} from "./expense-model";
import type { SplitState } from "./expense-split";

describe("categoryLabel", () => {
    it.each([
        ["Alimentos", "Alimentos"],
        ["  Renta  ", "Renta"],
        ["Despensa y hogar", "Despensa y hogar"],
        ["unknown", "unknown"],
        ["Unknown2", "Unknown2"],
        ["Unknown", null],
        ["  Unknown ", null],
        ["", null],
        ["   ", null],
    ])("%j se muestra como %j", (name, expected) => {
        expect(categoryLabel({ categoryName: name })).toBe(expected);
    });

    it("lee el nombre del gasto del fixture, coherente con su categoría", () => {
        expect(categoryLabel(expense())).toBe("Alimentos");
    });
});

const GLOBAL: GlobalRole[] = ["READER", "MEMBER", "SYSTEM_ADMIN"];
const GROUP: (GroupRole | null)[] = ["GROUP_ADMIN", "MEMBER", "READER", null];

describe("canRegisterExpense", () => {
    it.each(GLOBAL.flatMap((global) => GROUP.map((group) => [global, group] as const)))("%s × %s", (global, group) => {
        const expected = global !== "READER" && (group === "GROUP_ADMIN" || group === "MEMBER");
        expect(canRegisterExpense(global, group)).toBe(expected);
    });

    it("sin rol global no escribe", () => {
        expect(canRegisterExpense(null, "GROUP_ADMIN")).toBe(false);
    });
});

describe("canChoosePayer", () => {
    it("solo el administrador del hogar elige al pagador, sea cual sea el rol global", () => {
        expect(canChoosePayer("MEMBER", "GROUP_ADMIN")).toBe(true);
        expect(canChoosePayer("SYSTEM_ADMIN", "GROUP_ADMIN")).toBe(true);
        expect(canChoosePayer("SYSTEM_ADMIN", "MEMBER")).toBe(false);
        expect(canChoosePayer("SYSTEM_ADMIN", null)).toBe(false);
        expect(canChoosePayer("READER", "GROUP_ADMIN")).toBe(false);
        expect(canChoosePayer("MEMBER", "MEMBER")).toBe(false);
        expect(canChoosePayer("MEMBER", "READER")).toBe(false);
    });
});

describe("myShareOf", () => {
    const sample = expense({
        shares: [
            [ANA_ID, 0],
            [LUIS_ID, 100],
        ],
    });

    it("una parte de 0 es una parte válida", () => {
        expect(myShareOf(sample, ANA_ID)).toBe(0);
        expect(myShareOf(sample, LUIS_ID)).toBe(100);
    });

    it("sin participación o sin sesión devuelve null", () => {
        expect(myShareOf(sample, REA_ID)).toBeNull();
        expect(myShareOf(sample, null)).toBeNull();
    });
});

describe("payerLine", () => {
    const names = (id: string) => (id === LUIS_ID ? "Miembro ·c3d4" : "otro");

    it("distingue «Pagaste tú» de «Pagó {nombre}»", () => {
        expect(payerLine({ paidBy: ANA_ID }, ANA_ID, names)).toBe("Pagaste tú");
        expect(payerLine({ paidBy: LUIS_ID }, ANA_ID, names)).toBe("Pagó Miembro ·c3d4");
    });
});

describe("buildExpenseBody", () => {
    const members = [{ userId: ANA_ID }, { userId: LUIS_ID }, { userId: REA_ID }];
    const equal: SplitState = { mode: "equal", marked: new Set([ANA_ID, LUIS_ID, REA_ID]), amounts: new Map() };
    const value: ExpenseFormValue = {
        description: "  Despensa ",
        amount: "1860.00",
        categoryId: "c0000000-0000-4000-8000-000000000001",
        date: "2026-12-15",
        notes: "   ",
        paidBy: ANA_ID,
    };
    const ctx = {
        groupId: GROUP_ID,
        myId: ANA_ID,
        amountInCents: 186_000,
        today: "2026-12-15",
        timeZone: "America/Mexico_City",
        members,
        split: equal,
    };

    it("sin nota, con la fecha de hoy y pagando la persona de la sesión: sin notes, date ni paidBy", () => {
        expect(buildExpenseBody(value, ctx)).toEqual({
            groupId: GROUP_ID,
            categoryId: "c0000000-0000-4000-8000-000000000001",
            description: "Despensa",
            amountInCents: 186_000,
            splitType: "equal",
            participants: [{ userId: ANA_ID }, { userId: LUIS_ID }, { userId: REA_ID }],
        });
    });

    it("con nota, fecha anterior y otro pagador añade notes, date a mediodía civil y paidBy", () => {
        const body = buildExpenseBody({ ...value, notes: " Quincena ", date: "2026-12-01", paidBy: LUIS_ID }, ctx);
        expect(body).toMatchObject({ notes: "Quincena", date: "2026-12-01T12:00:00-06:00", paidBy: LUIS_ID });
    });

    it("exact lleva los montos escritos en centavos y en el orden de la lista", () => {
        const split: SplitState = {
            mode: "custom",
            marked: new Set([REA_ID, ANA_ID]),
            amounts: new Map([
                [REA_ID, "1,000.01"],
                [ANA_ID, "860.00"],
            ]),
        };
        const body = buildExpenseBody(value, { ...ctx, split });
        expect(body.splitType).toBe("exact");
        expect(body.participants).toEqual([
            { userId: ANA_ID, amountInCents: 86_000 },
            { userId: REA_ID, amountInCents: 100_001 },
        ]);
    });

    it("sin pagador elegido no envía paidBy", () => {
        expect(buildExpenseBody({ ...value, paidBy: "" }, ctx)).not.toHaveProperty("paidBy");
    });
});

describe("canManageExpense", () => {
    const luisPaid = { paidBy: LUIS_ID };

    it.each([
        ["MEMBER", "GROUP_ADMIN", true],
        ["MEMBER", "MEMBER", true],
        ["MEMBER", "READER", false],
        ["MEMBER", null, false],
        ["SYSTEM_ADMIN", "MEMBER", true],
        ["SYSTEM_ADMIN", "READER", false],
        ["SYSTEM_ADMIN", null, false],
        ["READER", "MEMBER", false],
    ] as const)("quien pagó, con rol global %s y del hogar %s → %s", (global, group, expected) => {
        expect(canManageExpense(luisPaid, LUIS_ID, global, group)).toBe(expected);
    });

    it("solo el administrador del hogar puede con gastos ajenos", () => {
        expect(canManageExpense(luisPaid, ANA_ID, "MEMBER", "GROUP_ADMIN")).toBe(true);
        expect(canManageExpense(luisPaid, ANA_ID, "SYSTEM_ADMIN", "GROUP_ADMIN")).toBe(true);
        expect(canManageExpense(luisPaid, ANA_ID, "SYSTEM_ADMIN", "MEMBER")).toBe(false);
        expect(canManageExpense(luisPaid, ANA_ID, "SYSTEM_ADMIN", null)).toBe(false);
    });

    it("un miembro que no pagó, o sin rol de grupo conocido, no puede", () => {
        expect(canManageExpense(luisPaid, ANA_ID, "MEMBER", "MEMBER")).toBe(false);
        expect(canManageExpense(luisPaid, ANA_ID, "MEMBER", null)).toBe(false);
        expect(canManageExpense(luisPaid, ANA_ID, null, "GROUP_ADMIN")).toBe(false);
    });
});

describe("toExpenseFormValue y toSplitState", () => {
    const members = [{ userId: ANA_ID }, { userId: LUIS_ID }, { userId: REA_ID }];

    it("precarga monto decimal, fecha civil, nota y pagador del gasto", () => {
        const value = toExpenseFormValue(expense({ notes: "Quincena" }), "America/Mexico_City");
        expect(value).toEqual({
            description: "Despensa",
            amount: "1860.00",
            categoryId: "c0000000-0000-4000-8000-000000000001",
            date: "2026-12-12",
            notes: "Quincena",
            paidBy: LUIS_ID,
        });
    });

    it("un reparto que coincide con el igualitario del servidor se muestra como partes iguales", () => {
        const split = toSplitState(
            expense({
                amountInCents: 10_000,
                shares: [
                    [ANA_ID, 3_334],
                    [LUIS_ID, 3_333],
                    [REA_ID, 3_333],
                ],
            }),
            members,
        );
        expect(split.mode).toBe("equal");
        expect([...split.marked]).toEqual([ANA_ID, LUIS_ID, REA_ID]);
    });

    it("un reparto distinto o con menos participantes que los marcados iguales se muestra personalizado", () => {
        const custom = toSplitState(expense(), members);
        expect(custom.mode).toBe("custom");
        expect(custom.amounts.get(REA_ID)).toBe("930.00");
        const partial = toSplitState(
            expense({
                amountInCents: 5_000,
                shares: [
                    [ANA_ID, 2_500],
                    [REA_ID, 2_500],
                ],
            }),
            members,
        );
        expect(partial.mode).toBe("equal");
        expect([...partial.marked]).toEqual([ANA_ID, REA_ID]);
    });
});

describe("buildUpdateExpenseBody", () => {
    const members = [{ userId: ANA_ID }, { userId: LUIS_ID }];
    const value: ExpenseFormValue = {
        description: " Despensa nueva ",
        amount: "100.00",
        categoryId: "c0000000-0000-4000-8000-000000000002",
        date: "2026-12-12",
        notes: "  ",
        paidBy: LUIS_ID,
    };
    const ctx = {
        amountInCents: 10_001,
        originalDate: "2026-12-12",
        originalIso: "2026-12-12T18:00:00.000Z",
        timeZone: "America/Mexico_City",
        members,
        split: { mode: "equal", marked: new Set([ANA_ID, LUIS_ID]), amounts: new Map() } satisfies SplitState,
    };

    it("manda el reparto igualitario en centavos, sin pagador ni grupo, y borra la nota vacía", () => {
        const body = buildUpdateExpenseBody(value, ctx);
        expect(body).toEqual({
            description: "Despensa nueva",
            categoryId: "c0000000-0000-4000-8000-000000000002",
            amountInCents: 10_001,
            notes: null,
            date: "2026-12-12T18:00:00.000Z",
            split: [
                { userId: ANA_ID, amountInCents: 5_001 },
                { userId: LUIS_ID, amountInCents: 5_000 },
            ],
        });
        expect(body).not.toHaveProperty("paidBy");
        expect(body).not.toHaveProperty("groupId");
    });

    it("una fecha distinta se manda a mediodía civil y el reparto personalizado respeta los montos", () => {
        const body = buildUpdateExpenseBody(
            { ...value, date: "2026-12-01", notes: "Nota" },
            {
                ...ctx,
                amountInCents: 10_000,
                split: {
                    mode: "custom",
                    marked: new Set([ANA_ID, LUIS_ID]),
                    amounts: new Map([
                        [ANA_ID, "30.00"],
                        [LUIS_ID, "70.00"],
                    ]),
                },
            },
        );
        expect(body.date).toBe("2026-12-01T12:00:00-06:00");
        expect(body.notes).toBe("Nota");
        expect(body.split).toEqual([
            { userId: ANA_ID, amountInCents: 3_000 },
            { userId: LUIS_ID, amountInCents: 7_000 },
        ]);
    });
});
