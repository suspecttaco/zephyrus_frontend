import { ANA_ID, GROUP_ID, LUIS_ID, REA_ID } from "@app/core/groups/group-fixtures";
import type { GlobalRole } from "@app/core/auth";
import type { GroupRole } from "@app/core/groups";
import { expense } from "./expense-fixtures";
import {
    buildExpenseBody,
    canChoosePayer,
    canRegisterExpense,
    categoryIcon,
    myShareOf,
    payerLine,
    type ExpenseFormValue,
} from "./expense-model";
import type { SplitState } from "./expense-split";

const GLOBAL: GlobalRole[] = ["READER", "MEMBER", "HOUSEHOLD_ADMIN"];
const GROUP: (GroupRole | null)[] = ["GROUP_ADMIN", "MEMBER", "READER", null];

describe("canRegisterExpense", () => {
    it.each(GLOBAL.flatMap((global) => GROUP.map((group) => [global, group] as const)))("%s × %s", (global, group) => {
        const expected =
            global === "HOUSEHOLD_ADMIN" || (global === "MEMBER" && (group === "GROUP_ADMIN" || group === "MEMBER"));
        expect(canRegisterExpense(global, group)).toBe(expected);
    });

    it("sin rol global no escribe", () => {
        expect(canRegisterExpense(null, "GROUP_ADMIN")).toBe(false);
    });
});

describe("canChoosePayer", () => {
    it("solo el administrador del grupo o el global eligen al pagador", () => {
        expect(canChoosePayer("MEMBER", "GROUP_ADMIN")).toBe(true);
        expect(canChoosePayer("HOUSEHOLD_ADMIN", null)).toBe(true);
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

describe("categoryIcon", () => {
    it.each([
        ["Alimentos", "shopping_bag"],
        ["Renta", "home"],
        ["Servicios", "receipt_long"],
        ["Transporte", "directions_car"],
        ["Entretenimiento", "theaters"],
        ["Salud", "health_and_safety"],
        ["Otros", "sell"],
        ["Mascotas", "sell"],
        [undefined, "sell"],
    ])("%s → %s", (name, icon) => {
        expect(categoryIcon(name)).toBe(icon);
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
