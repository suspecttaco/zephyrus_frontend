import { ANA_ID, LUIS_ID } from "@app/core/groups/group-fixtures";
import { DEBT_AGGREGATE, event, EXPENSE_AGGREGATE, SETTLEMENT_AGGREGATE } from "./activity-fixtures";
import {
    describeEvent,
    EVENT_PHRASES,
    eventTarget,
    GROUP_EVENT_TYPES,
    stampOfEvent,
    type GroupEventType,
} from "./activity-model";

const names: Record<string, string> = { [LUIS_ID]: "Luis", [ANA_ID]: "Ana" };
const nameOf = (id: string) => names[id] ?? "Miembro";

const EXPECTED_TYPES: GroupEventType[] = [
    "expense.created",
    "expense.updated",
    "expense.deleted",
    "participation.created",
    "participation.updated",
    "participation.deleted",
    "settlement.created",
    "settlement.updated",
    "settlement.deleted",
    "settlement.status_changed",
    "settlement.settled",
    "loan.registered",
    "loan.payment_registered",
    "loan.liquidated",
    "investment.created",
    "investment.contribution_registered",
    "investment.return_registered",
    "shopping_list.created",
    "shopping_list.item_added",
    "shopping_list.item_purchased",
    "household_debt.created",
    "household_debt.collected",
    "household_debt.settled",
    "household_debt.cancelled",
    "household_debt.disputed",
    "household_debt.dispute_withdrawn",
    "household_debt.dispute_resolved",
];

const withMoney = { amountInCents: 59_900 };

describe("EVENT_PHRASES", () => {
    it("cubre exactamente los 27 tipos de evento con hogar del enum generado", () => {
        expect([...GROUP_EVENT_TYPES].sort()).toEqual([...EXPECTED_TYPES].sort());
        expect(GROUP_EVENT_TYPES).toHaveLength(27);
        for (const type of EXPECTED_TYPES) {
            expect(EVENT_PHRASES[type]).toBeTypeOf("function");
        }
    });

    it.each([
        ["expense.created", withMoney, "Luis registró un gasto de $599.00."],
        ["expense.created", {}, "Luis registró un gasto."],
        ["expense.updated", withMoney, "Luis editó un gasto."],
        ["expense.deleted", {}, "Luis eliminó un gasto."],
        ["participation.created", {}, "Luis sumó a alguien a un gasto."],
        ["participation.updated", {}, "Luis cambió una participación en un gasto."],
        ["participation.deleted", {}, "Luis quitó una participación de un gasto."],
        ["settlement.created", { status: "CALCULATED_PENDING" }, "Luis creó una liquidación."],
        ["settlement.created", withMoney, "Luis creó una liquidación de $599.00."],
        ["settlement.updated", {}, "Luis editó una liquidación."],
        ["settlement.deleted", {}, "Luis eliminó una liquidación."],
        ["settlement.settled", {}, "Luis saldó una liquidación."],
        ["loan.registered", withMoney, "Luis registró un préstamo de $599.00."],
        ["loan.payment_registered", {}, "Luis registró un pago de un préstamo."],
        ["loan.liquidated", {}, "Luis liquidó un préstamo."],
        ["investment.created", {}, "Luis registró una inversión."],
        ["investment.contribution_registered", withMoney, "Luis registró una aportación a una inversión de $599.00."],
        ["investment.return_registered", {}, "Luis registró un rendimiento de una inversión."],
        ["shopping_list.created", {}, "Luis creó una lista de compras."],
        ["shopping_list.item_added", {}, "Luis agregó un artículo a una lista de compras."],
        ["shopping_list.item_purchased", {}, "Luis marcó un artículo como comprado."],
        ["household_debt.created", withMoney, "Luis registró una deuda del hogar de $599.00."],
        [
            "household_debt.collected",
            { amountInCents: 20_000 },
            "Luis registró un cobro de $200.00 de una deuda del hogar.",
        ],
        ["household_debt.collected", {}, "Luis registró un cobro de una deuda del hogar."],
        ["household_debt.settled", {}, "Luis saldó una deuda del hogar."],
        ["household_debt.cancelled", {}, "Luis anuló una deuda del hogar."],
        ["household_debt.disputed", {}, "Luis disputó una deuda del hogar."],
        ["household_debt.dispute_withdrawn", {}, "Luis retiró la disputa de una deuda del hogar."],
        ["household_debt.dispute_resolved", {}, "Luis resolvió la disputa de una deuda del hogar."],
    ] as const)("%s %j → «%s»", (type, payload, expected) => {
        expect(describeEvent(event({ type, payload }), nameOf)).toBe(expected);
    });

    it.each([
        ["CALCULATED_PENDING", "Luis reabrió una liquidación."],
        ["NOTIFIED", "Luis notificó una liquidación."],
        ["PAID_UNDER_REVIEW", "Luis declaró el pago de una liquidación."],
        ["VERIFIED_SETTLED", "Luis verificó una liquidación."],
        ["CANCELLED", "Luis anuló una liquidación."],
    ])("settlement.status_changed hacia %s → «%s»", (toStatus, expected) => {
        expect(describeEvent(event({ type: "settlement.status_changed", payload: { toStatus } }), nameOf)).toBe(
            expected,
        );
    });

    it("una transición desconocida o sin destino cae en la frase genérica", () => {
        expect(
            describeEvent(event({ type: "settlement.status_changed", payload: { toStatus: "NUEVA" } }), nameOf),
        ).toBe("Luis realizó un cambio en el hogar.");
        expect(describeEvent(event({ type: "settlement.status_changed", payload: {} }), nameOf)).toBe(
            "Luis realizó un cambio en el hogar.",
        );
    });

    it.each([59.5, "599", null, Number.MAX_SAFE_INTEGER + 2])(
        "el monto %j no es un entero seguro y se omite",
        (amount) => {
            expect(describeEvent(event({ payload: { amountInCents: amount } }), nameOf)).toBe(
                "Luis registró un gasto.",
            );
        },
    );

    it("un tipo sin frase conocida cae en «{Persona} realizó un cambio en el hogar.»", () => {
        expect(describeEvent(event({ type: "contact.created", aggregate: "contact" }), nameOf)).toBe(
            "Luis realizó un cambio en el hogar.",
        );
        expect(describeEvent(event({ type: "toString" as never }), nameOf)).toBe("Luis realizó un cambio en el hogar.");
    });

    it("el nombre de quien actuó sale del directorio", () => {
        expect(describeEvent(event({ actorId: ANA_ID }), nameOf)).toBe("Ana registró un gasto de $599.00.");
        expect(describeEvent(event({ actorId: "desconocido" }), nameOf)).toBe("Miembro registró un gasto de $599.00.");
    });
});

describe("eventTarget", () => {
    it.each([
        ["expense.created", EXPENSE_AGGREGATE, ["/gastos-grupo", EXPENSE_AGGREGATE]],
        ["expense.updated", EXPENSE_AGGREGATE, ["/gastos-grupo", EXPENSE_AGGREGATE]],
        ["settlement.created", SETTLEMENT_AGGREGATE, ["/liquidaciones", SETTLEMENT_AGGREGATE]],
        ["settlement.status_changed", SETTLEMENT_AGGREGATE, ["/liquidaciones", SETTLEMENT_AGGREGATE]],
        ["settlement.settled", SETTLEMENT_AGGREGATE, ["/liquidaciones", SETTLEMENT_AGGREGATE]],
        ["household_debt.created", DEBT_AGGREGATE, ["/deudas", DEBT_AGGREGATE]],
        ["household_debt.dispute_resolved", DEBT_AGGREGATE, ["/deudas", DEBT_AGGREGATE]],
    ] as const)("%s enlaza a %j", (type, aggregateId, path) => {
        expect(eventTarget(event({ type, aggregateId }))).toEqual({ path: [...path] });
    });

    it.each([
        "expense.deleted",
        "settlement.deleted",
        "loan.registered",
        "investment.created",
        "shopping_list.created",
    ] as const)("%s no enlaza", (type) => {
        expect(eventTarget(event({ type }))).toBeNull();
    });

    it("la participación enlaza al gasto de su payload y sin él no enlaza", () => {
        expect(
            eventTarget(event({ type: "participation.created", payload: { expenseId: EXPENSE_AGGREGATE } })),
        ).toEqual({
            path: ["/gastos-grupo", EXPENSE_AGGREGATE],
        });
        expect(eventTarget(event({ type: "participation.created", payload: {} }))).toBeNull();
        expect(eventTarget(event({ type: "participation.deleted", payload: { expenseId: "" } }))).toBeNull();
    });
});

describe("stampOfEvent", () => {
    it("une la fecha y la hora con un punto medio en la zona de México", () => {
        const now = new Date("2026-12-15T18:00:00Z");
        expect(stampOfEvent("2026-12-05T20:20:00.000Z", now, "America/Mexico_City")).toBe("5 dic 2026 · 14:20");
    });
});
