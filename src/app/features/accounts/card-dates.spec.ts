import { paymentDeadlineOf } from "./account-model";
import { cardDates, type CardDatesInput } from "./card-dates";

function input(patch: Partial<CardDatesInput>): CardDatesInput {
    return {
        cutOffDay: 18,
        paymentDueDays: 10,
        currentPaymentDueDate: "2026-12-28",
        daysUntilPaymentDue: 9,
        nextCutOffDate: "2027-01-18",
        nextPaymentDueDate: "2027-01-28",
        ...patch,
    };
}

interface Row {
    name: string;
    today: string;
    card: CardDatesInput;
    pending: { statementCutOff: string; dueDate: string; days: number } | null;
    open: { cutOff: string; dueDate: string; days: number } | null;
    deadline: string | null;
}

const ROWS: Row[] = [
    {
        name: "caso base: corte 18, 10 días, hoy 19 dic",
        today: "2026-12-19",
        card: input({}),
        pending: { statementCutOff: "2026-12-18", dueDate: "2026-12-28", days: 9 },
        open: { cutOff: "2027-01-18", dueDate: "2027-01-28", days: 40 },
        deadline: "2026-12-28",
    },
    {
        name: "hoy 28 dic: el pago del estado cerrado vence hoy",
        today: "2026-12-28",
        card: input({ daysUntilPaymentDue: 0 }),
        pending: { statementCutOff: "2026-12-18", dueDate: "2026-12-28", days: 0 },
        open: { cutOff: "2027-01-18", dueDate: "2027-01-28", days: 31 },
        deadline: "2026-12-28",
    },
    {
        name: "hoy 29 dic: sin pago pendiente solo queda el ciclo abierto",
        today: "2026-12-29",
        card: input({ currentPaymentDueDate: null, daysUntilPaymentDue: null }),
        pending: null,
        open: { cutOff: "2027-01-18", dueDate: "2027-01-28", days: 30 },
        deadline: "2027-01-28",
    },
    {
        name: "sin días de pago no hay pares",
        today: "2026-12-19",
        card: input({
            paymentDueDays: null,
            currentPaymentDueDate: null,
            daysUntilPaymentDue: null,
            nextPaymentDueDate: null,
        }),
        pending: null,
        open: null,
        deadline: null,
    },
    {
        name: "sin día de corte no hay pares",
        today: "2026-12-19",
        card: input({
            cutOffDay: null,
            currentPaymentDueDate: null,
            daysUntilPaymentDue: null,
            nextCutOffDate: null,
            nextPaymentDueDate: null,
        }),
        pending: null,
        open: null,
        deadline: null,
    },
    {
        name: "corte 31 en un mes de 28 días",
        today: "2027-03-01",
        card: input({
            cutOffDay: 31,
            paymentDueDays: 5,
            currentPaymentDueDate: "2027-03-05",
            daysUntilPaymentDue: 4,
            nextCutOffDate: "2027-03-31",
            nextPaymentDueDate: "2027-04-05",
        }),
        pending: { statementCutOff: "2027-02-28", dueDate: "2027-03-05", days: 4 },
        open: { cutOff: "2027-03-31", dueDate: "2027-04-05", days: 35 },
        deadline: "2027-03-05",
    },
    {
        name: "corte 25 dic con 28 días de plazo cruza el año",
        today: "2026-12-26",
        card: input({
            cutOffDay: 25,
            paymentDueDays: 28,
            currentPaymentDueDate: "2027-01-22",
            daysUntilPaymentDue: 27,
            nextCutOffDate: "2027-01-25",
            nextPaymentDueDate: "2027-02-22",
        }),
        pending: { statementCutOff: "2026-12-25", dueDate: "2027-01-22", days: 27 },
        open: { cutOff: "2027-01-25", dueDate: "2027-02-22", days: 58 },
        deadline: "2027-01-22",
    },
    {
        name: "febrero bisiesto",
        today: "2028-03-01",
        card: input({
            cutOffDay: 31,
            paymentDueDays: 10,
            currentPaymentDueDate: "2028-03-10",
            daysUntilPaymentDue: 9,
            nextCutOffDate: "2028-03-31",
            nextPaymentDueDate: "2028-04-10",
        }),
        pending: { statementCutOff: "2028-02-29", dueDate: "2028-03-10", days: 9 },
        open: { cutOff: "2028-03-31", dueDate: "2028-04-10", days: 40 },
        deadline: "2028-03-10",
    },
    {
        name: "febrero no bisiesto",
        today: "2027-03-01",
        card: input({
            cutOffDay: 31,
            paymentDueDays: 10,
            currentPaymentDueDate: "2027-03-10",
            daysUntilPaymentDue: 9,
            nextCutOffDate: "2027-03-31",
            nextPaymentDueDate: "2027-04-10",
        }),
        pending: { statementCutOff: "2027-02-28", dueDate: "2027-03-10", days: 9 },
        open: { cutOff: "2027-03-31", dueDate: "2027-04-10", days: 40 },
        deadline: "2027-03-10",
    },
];

describe("cardDates", () => {
    it.each(ROWS)("$name", ({ today, card, pending, open, deadline }) => {
        expect(cardDates(card, today)).toEqual({ pending, open, deadline });
    });

    it("deadline es la misma fecha que paymentDeadlineOf en todos los casos", () => {
        for (const row of ROWS) {
            expect(cardDates(row.card, row.today).deadline).toBe(paymentDeadlineOf(row.card));
        }
    });

    it("sin daysUntilPaymentDue los días del estado cerrado se calculan con today", () => {
        const result = cardDates(input({ daysUntilPaymentDue: null }), "2026-12-19");
        expect(result.pending?.days).toBe(9);
    });

    it("nunca empareja el corte del ciclo abierto con el pago del estado cerrado", () => {
        const result = cardDates(input({}), "2026-12-19");
        expect(result.open?.cutOff).toBe("2027-01-18");
        expect(result.open?.dueDate).not.toBe(result.pending?.dueDate);
        expect(result.pending?.statementCutOff).toBe("2026-12-18");
    });
});

const STATE = {
    statementCutOffDate: "2026-12-10",
    statementDueDate: "2026-12-28",
    daysUntilStatementDue: 9,
    statementBalanceInCents: 100_000,
    statementPaidInCents: 0,
    payableInCents: 100_000,
    unbilledInCents: 0,
} as const;

describe("cardDates con el estado cerrado", () => {
    it("payable > 0: el pendiente sale del corte, la fecha límite y los días del estado", () => {
        const result = cardDates(input({ ...STATE, currentPaymentDueDate: "2026-12-30" }), "2026-12-19");
        expect(result.pending).toEqual({ statementCutOff: "2026-12-10", dueDate: "2026-12-28", days: 9 });
        expect(result.deadline).toBe("2026-12-28");
        expect(result.open).toEqual({ cutOff: "2027-01-18", dueDate: "2027-01-28", days: 40 });
    });

    it("estado vencido: el pendiente sigue ahí con días negativos", () => {
        const result = cardDates(
            input({ ...STATE, statementDueDate: "2026-12-15", daysUntilStatementDue: -4, currentPaymentDueDate: null }),
            "2026-12-19",
        );
        expect(result.pending).toEqual({ statementCutOff: "2026-12-10", dueDate: "2026-12-15", days: -4 });
        expect(result.deadline).toBe("2026-12-15");
    });

    it("payable 0 con saldo cargado: no hay pendiente aunque currentPaymentDueDate exista", () => {
        const result = cardDates(
            input({ ...STATE, statementBalanceInCents: 0, payableInCents: 0, unbilledInCents: 182_483 }),
            "2026-12-19",
        );
        expect(result.pending).toBeNull();
        expect(result.deadline).toBe("2027-01-28");
    });

    it("sin la fecha límite del estado (sin días de pago) no hay pendiente", () => {
        const result = cardDates(
            input({ ...STATE, statementDueDate: null, daysUntilStatementDue: null }),
            "2026-12-19",
        );
        expect(result.pending).toBeNull();
    });

    it("sin días en el estado los calcula con today", () => {
        expect(cardDates(input({ ...STATE, daysUntilStatementDue: null }), "2026-12-19").pending?.days).toBe(9);
    });

    it("campos null o undefined: rige la derivación anterior", () => {
        const nulls = { ...STATE, payableInCents: null };
        expect(cardDates(input(nulls), "2026-12-19").pending).toEqual({
            statementCutOff: "2026-12-18",
            dueDate: "2026-12-28",
            days: 9,
        });
        expect(cardDates(input({}), "2026-12-19").pending?.statementCutOff).toBe("2026-12-18");
    });

    it("deadline coincide con paymentDeadlineOf también con estado", () => {
        const cases = [
            input({ ...STATE }),
            input({ ...STATE, payableInCents: 0 }),
            input({ ...STATE, statementDueDate: null, daysUntilStatementDue: null }),
        ];
        for (const card of cases) {
            expect(cardDates(card, "2026-12-19").deadline).toBe(paymentDeadlineOf(card));
        }
    });
});
