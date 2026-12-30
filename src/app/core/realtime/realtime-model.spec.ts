import { parseRealtimeMessage, REALTIME_LIMITS } from "./realtime-model";
import { frame, READY_FRAME, REAL_MESSAGES } from "./realtime-fixtures";

const message = (value: unknown) => parseRealtimeMessage(typeof value === "string" ? value : JSON.stringify(value));

describe("parseRealtimeMessage", () => {
    it("reconoce connection.ready y el intervalo del latido", () => {
        expect(parseRealtimeMessage(READY_FRAME)).toEqual({ kind: "ready", heartbeatIntervalMs: 30_000 });
    });

    it("sin intervalo válido el latido cae al valor por omisión", () => {
        expect(message({ type: "connection.ready", data: {} })).toEqual({ kind: "ready", heartbeatIntervalMs: 30_000 });
    });

    it.each(Object.entries(REAL_MESSAGES))("acepta el mensaje real %s", (_name, real) => {
        expect(parseRealtimeMessage(frame(real))).toEqual({ kind: "event", message: real });
    });

    it.each(["installmentRescheduled", "installmentUpdated"] as const)("%s se admite como evento de compra", (name) => {
        expect(message(REAL_MESSAGES[name])).toEqual({ kind: "event", message: REAL_MESSAGES[name] });
    });

    it("installment.charged se admite aunque el OpenAPI no lo documente", () => {
        expect(message(REAL_MESSAGES.installmentCharged)).toEqual({
            kind: "event",
            message: REAL_MESSAGES.installmentCharged,
        });
    });

    it("expense.created admite categoría nula y las cuotas nulas de una mensualidad", () => {
        const expense = {
            ...REAL_MESSAGES.expenseCreated,
            data: { ...REAL_MESSAGES.expenseCreated.data, categoryId: null },
        };
        expect(message(expense)).toEqual({ kind: "event", message: expense });
        const charged = {
            ...REAL_MESSAGES.installmentCharged,
            data: { ...REAL_MESSAGES.installmentCharged.data, paidInstallments: null, totalInstallments: null },
        };
        expect(message(charged)).toEqual({ kind: "event", message: charged });
    });

    it.each([
        ["falta el id", { ...REAL_MESSAGES.balanceChanged, id: undefined }],
        ["id vacío", { ...REAL_MESSAGES.balanceChanged, id: "" }],
        ["falta occurredAt", { ...REAL_MESSAGES.balanceChanged, occurredAt: undefined }],
        ["falta el grupo en un mensaje de hogar", { ...REAL_MESSAGES.balanceChanged, groupId: null }],
        [
            "grupo en una mensualidad",
            { ...REAL_MESSAGES.installmentPaid, groupId: "dddddddd-dddd-4ddd-8ddd-dddddddd0001" },
        ],
        ["falta data", { ...REAL_MESSAGES.balanceChanged, data: undefined }],
        ["data no es objeto", { ...REAL_MESSAGES.balanceChanged, data: "x" }],
        ["balance.changed sin causa", { ...REAL_MESSAGES.balanceChanged, data: {} }],
        [
            "monto fraccionario",
            { ...REAL_MESSAGES.expenseCreated, data: { ...REAL_MESSAGES.expenseCreated.data, amountInCents: 10.5 } },
        ],
        [
            "monto como texto",
            { ...REAL_MESSAGES.expenseCreated, data: { ...REAL_MESSAGES.expenseCreated.data, amountInCents: "100" } },
        ],
        [
            "pagador vacío",
            { ...REAL_MESSAGES.expenseCreated, data: { ...REAL_MESSAGES.expenseCreated.data, paidBy: null } },
        ],
        [
            "presupuesto sin límite",
            {
                ...REAL_MESSAGES.budgetExceeded,
                data: { ...REAL_MESSAGES.budgetExceeded.data, limitAmountInCents: null },
            },
        ],
        [
            "mensualidad sin cuenta",
            { ...REAL_MESSAGES.installmentPaid, data: { ...REAL_MESSAGES.installmentPaid.data, accountId: undefined } },
        ],
    ])("ignora un mensaje con %s", (_name, bad) => {
        expect(message(bad)).toBeNull();
    });

    it("ignora JSON roto, valores que no son objeto, tipos desconocidos y datos que no son texto", () => {
        expect(message("{no es json")).toBeNull();
        expect(message("42")).toBeNull();
        expect(message("null")).toBeNull();
        expect(message("[]")).toBeNull();
        expect(message({ id: "x" })).toBeNull();
        expect(message({ ...REAL_MESSAGES.balanceChanged, type: "notification.created" })).toBeNull();
        expect(parseRealtimeMessage(new ArrayBuffer(8))).toBeNull();
        expect(parseRealtimeMessage(undefined)).toBeNull();
        expect(parseRealtimeMessage(new Blob(["x"]))).toBeNull();
    });

    it("ignora un mensaje enorme sin intentar leerlo", () => {
        const huge = frame({
            ...REAL_MESSAGES.balanceChanged,
            data: { cause: "x".repeat(REALTIME_LIMITS.maxMessageChars) },
        });
        expect(parseRealtimeMessage(huge)).toBeNull();
    });
});

describe("budget.exceeded y categoryName (F69 R19)", () => {
    const raw = (data: Record<string, unknown>) =>
        JSON.stringify({
            ...REAL_MESSAGES.budgetExceeded,
            data: { ...REAL_MESSAGES.budgetExceeded.data, ...data },
        });

    it("se admite con nombre o sin él y se descarta si no es texto", () => {
        expect(parseRealtimeMessage(raw({}))?.kind).toBe("event");
        expect(parseRealtimeMessage(raw({ categoryName: undefined }))?.kind).toBe("event");
        expect(parseRealtimeMessage(raw({ categoryName: 3 }))).toBeNull();
    });
});
