import { modalLink } from "@app/shared";
import { buildAgenda } from "./agenda-model";
import {
    card,
    emptySummary,
    ORO,
    overdueCard,
    payableCard,
    PLAZO,
    settledCard,
    upcoming,
    VISA,
} from "./dashboard-fixtures";
import type { DashboardCard, DashboardUpcomingItem } from "./dashboard-model";

const day = (iso: string) => `d:${iso}`;

function summaryWith(items: DashboardUpcomingItem[], cards: DashboardCard[] = [], reconciled = true) {
    return emptySummary({
        upcoming: { windowDays: 30, truncated: false, items },
        owes: { ...emptySummary().owes, cards },
        reconciled,
    });
}

const recurring = (id: string, date: string, days: number, patch: Partial<DashboardUpcomingItem> = {}) =>
    upcoming({
        kind: "RECURRING_PAYMENT",
        sourceId: id,
        accountId: VISA,
        accountName: "Visa",
        description: `Pago ${id}`,
        dueDate: date,
        daysUntilDue: days,
        amountInCents: 59_900,
        ...patch,
    });

describe("buildAgenda: orden", () => {
    it("ordena por fecha con los vencidos primero y desempata por tipo (tarjeta, recurrente, mensualidad, corte)", () => {
        const items = [
            upcoming({
                kind: "INSTALLMENT",
                sourceId: "p1",
                description: "Laptop",
                dueDate: "2026-12-15",
                daysUntilDue: 3,
            }),
            recurring("r1", "2026-12-15", 3),
            upcoming({ kind: "CARD_PAYMENT", dueDate: "2026-12-15", daysUntilDue: 3 }),
            recurring("late", "2026-12-10", -2, { overdue: true }),
        ];
        const agenda = buildAgenda(
            summaryWith(items, [card({ nextCutOffDate: "2026-12-15", daysUntilCutOff: 3 })]),
            30,
            true,
            day,
        );
        expect(agenda.rows.map((row) => row.kind)).toEqual([
            "RECURRING_PAYMENT",
            "CARD_PAYMENT",
            "RECURRING_PAYMENT",
            "INSTALLMENT",
            "CUTOFF",
        ]);
        expect(agenda.rows[0]).toMatchObject({ overdue: true, urgent: true });
    });

    it("la deuda de hogar agrupada no tiene fecha y queda al final con su conteo de pagos", () => {
        const debts = [
            upcoming({
                kind: "DEBT",
                sourceId: "h1",
                description: "Casa",
                dueDate: null,
                daysUntilDue: null,
                amountInCents: 10_000,
            }),
            upcoming({
                kind: "DEBT",
                sourceId: "h1",
                description: "Casa",
                dueDate: null,
                daysUntilDue: null,
                amountInCents: 5_000,
            }),
        ];
        const agenda = buildAgenda(summaryWith([...debts, recurring("r1", "2026-12-20", 8)]), 30, true, day);
        expect(agenda.rows.map((row) => row.kind)).toEqual(["RECURRING_PAYMENT", "DEBT"]);
        expect(agenda.rows[1]).toMatchObject({
            title: "Pagos pendientes en Casa",
            amountInCents: 15_000,
            support: "2 pagos",
            due: null,
            link: null,
            action: null,
        });
    });
});

describe("buildAgenda: cortes", () => {
    const cards = [
        card({ accountId: VISA, name: "Visa", nextCutOffDate: "2026-12-15", daysUntilCutOff: 3 }),
        card({ accountId: ORO, name: "Oro", nextCutOffDate: "2027-01-20", daysUntilCutOff: 39 }),
        card({
            accountId: "sin-corte",
            name: "Sin corte",
            cutOffDay: null,
            nextCutOffDate: null,
            daysUntilCutOff: null,
        }),
    ];

    it("solo entran los cortes dentro de la ventana elegida, con título, uso y «Ver ciclo»", () => {
        const week = buildAgenda(summaryWith([], cards), 7, true, day);
        expect(week.rows).toHaveLength(1);
        expect(week.rows[0]).toMatchObject({
            kind: "CUTOFF",
            title: "Corte de tarjeta Visa",
            support: "d:2026-12-15 · 37 % de uso",
            link: ["/cuentas", VISA],
            action: { label: "Ver ciclo", commands: ["/cuentas", VISA], emphasis: "link" },
            amountInCents: 250_000,
            estimated: true,
        });
        expect(buildAgenda(summaryWith([], cards), 90, true, day).rows).toHaveLength(2);
    });

    it("el corte en el borde de la ventana entra y uno un día después no", () => {
        const edge = [
            card({ nextCutOffDate: "2026-12-19", daysUntilCutOff: 7 }),
            card({ accountId: ORO, nextCutOffDate: "2026-12-20", daysUntilCutOff: 8 }),
        ];
        expect(buildAgenda(summaryWith([], edge), 7, true, day).rows.map((row) => row.link?.[1])).toEqual([VISA]);
    });

    it("cada fila de corte de la ventana lleva la deuda cargada, incluido el cero, sin tope de cuatro", () => {
        const many = ["a", "b", "c", "d", "e", "f"].map((id, index) =>
            card({
                accountId: id,
                name: id,
                nextCutOffDate: "2026-12-20",
                daysUntilCutOff: index + 1,
                usedCreditInCents: index * 1_000,
            }),
        );
        const rows = buildAgenda(summaryWith([], many), 30, true, day).rows;
        expect(rows.map((row) => row.amountInCents)).toEqual([0, 1_000, 2_000, 3_000, 4_000, 5_000]);
        expect(rows.every((row) => row.estimated)).toBe(true);
    });

    it("no suma mensualidades ni recurrentes proyectados al importe del corte", () => {
        const rows = buildAgenda(
            summaryWith(
                [recurring("r1", "2026-12-14", 2)],
                [card({ usedCreditInCents: 70_000, totalDebtInCents: 900_000, installmentDebtInCents: 830_000 })],
            ),
            30,
            true,
            day,
        ).rows;
        expect(rows.find((row) => row.kind === "CUTOFF")?.amountInCents).toBe(70_000);
    });
});

describe("buildAgenda: acciones y roles", () => {
    const items = [
        recurring("r1", "2026-12-13", 1),
        recurring("r1", "2026-12-20", 8),
        upcoming({ kind: "CARD_PAYMENT", dueDate: "2026-12-30", daysUntilDue: 18 }),
    ];

    it("solo la ocurrencia más antigua del pago recurrente es confirmable y lleva el énfasis primario si urge", () => {
        const rows = buildAgenda(summaryWith(items), 30, true, day).rows;
        expect(rows[0].action).toMatchObject({
            label: "Confirmar",
            commands: modalLink("pago-recurrente", "r1", "confirmar", { ocurrencia: "2026-12-13" }),
            emphasis: "primary",
        });
        expect(rows[1].action).toBeNull();
        expect(rows[2].action).toBeNull();
    });

    it("el lector no recibe acciones en los pagos y el pago de tarjeta nunca lleva botón", () => {
        const rows = buildAgenda(summaryWith(items), 30, false, day).rows;
        expect(rows.every((row) => row.action === null)).toBe(true);
    });

    it("la mensualidad no tiene acción y dice su número en el apoyo", () => {
        const rows = buildAgenda(
            summaryWith([
                upcoming({
                    kind: "INSTALLMENT",
                    sourceId: "p1",
                    accountName: "Visa",
                    description: "Laptop",
                    installmentNumber: 2,
                    totalInstallments: 6,
                }),
            ]),
            30,
            true,
            day,
        ).rows;
        expect(rows[0].action).toBeNull();
        expect(rows[0].support).toBe("Visa · Mensualidad 2 de 6");
    });

    it("el pago de tarjeta dice si es de un estado cerrado o de un ciclo abierto", () => {
        const closed = card({ currentPaymentDueDate: "2026-12-20", paymentDueDays: 20 });
        const rows = buildAgenda(
            summaryWith([upcoming({ kind: "CARD_PAYMENT", dueDate: "2026-12-20" })], [closed]),
            30,
            true,
            day,
        ).rows;
        const payment = rows.find((row) => row.kind === "CARD_PAYMENT");
        expect(payment?.support).toBe("Estado cerrado el d:2026-11-30");
    });
});

describe("buildAgenda: pago de tarjeta con el estado cerrado", () => {
    const payment = (patch: Partial<DashboardUpcomingItem> = {}) =>
        upcoming({ kind: "CARD_PAYMENT", dueDate: "2026-12-18", daysUntilDue: 6, amountInCents: 250_000, ...patch });

    it("el importe es el payable del ítem y el apoyo dice el corte del estado cuya fecha límite coincide", () => {
        const rows = buildAgenda(summaryWith([payment()], [payableCard()]), 30, true, day).rows;
        const row = rows.find((candidate) => candidate.kind === "CARD_PAYMENT");
        expect(row).toMatchObject({
            amountInCents: 250_000,
            support: "Estado cerrado el d:2026-12-10",
            overdue: false,
        });
    });

    it("un estado vencido entra con «Hace N días», urgencia y el corte de su estado", () => {
        const item = payment({
            sourceId: PLAZO,
            accountId: PLAZO,
            dueDate: "2026-12-08",
            daysUntilDue: -4,
            overdue: true,
            amountInCents: 90_000,
        });
        const row = buildAgenda(summaryWith([item], [overdueCard()]), 30, true, day).rows[0];
        expect(row).toMatchObject({
            overdue: true,
            urgent: true,
            amountInCents: 90_000,
            support: "Estado cerrado el d:2026-11-10",
            due: { text: "Venció hace 4 días", tone: "error" },
        });
    });

    it("el caso del humano (estado en cero con cargos posteriores) no trae pago de tarjeta ni alertas de pago", () => {
        const summary = summaryWith([], [settledCard({ nextCutOffDate: "2027-01-06", daysUntilCutOff: 17 })]);
        const agenda = buildAgenda(summary, 30, true, day);
        expect(agenda.rows.filter((row) => row.kind === "CARD_PAYMENT")).toEqual([]);
        expect(agenda.noticeCount).toBe(0);
    });

    it("sin estado (campos null) rige la derivación anterior y no rompe", () => {
        const closed = card({ currentPaymentDueDate: "2026-12-20", paymentDueDays: 20 });
        const rows = buildAgenda(summaryWith([payment({ dueDate: "2026-12-20" })], [closed]), 30, true, day).rows;
        const row = rows.find((candidate) => candidate.kind === "CARD_PAYMENT");
        expect(row?.support).toBe("Estado cerrado el d:2026-11-30");
    });

    it("con estado, un pago que no coincide con su fecha límite no inventa apoyo del ciclo abierto", () => {
        const stateful = payableCard({ nextPaymentDueDate: "2027-01-04" });
        const rows = buildAgenda(summaryWith([payment({ dueDate: "2027-01-04" })], [stateful]), 30, true, day).rows;
        const row = rows.find((candidate) => candidate.kind === "CARD_PAYMENT");
        expect(row).toBeDefined();
        expect(row?.support).toBeNull();
    });
});

describe("buildAgenda: avisos", () => {
    it("cuenta todas las alertas (mostradas y ocultas) y deja como avisos solo vencidos y saldos sin cuadrar", () => {
        const items = [
            recurring("late", "2026-12-10", -2, { overdue: true }),
            recurring("a", "2026-12-12", 0),
            recurring("b", "2026-12-13", 1),
            recurring("c", "2026-12-14", 2),
            recurring("d", "2026-12-15", 3),
        ];
        const agenda = buildAgenda(
            summaryWith(items, [card({ nextCutOffDate: "2026-12-14", daysUntilCutOff: 2 })], false),
            30,
            true,
            day,
        );
        expect(agenda.notices.map((notice) => notice.id)).toEqual(["overdue", "stale"]);
        expect(agenda.noticeCount).toBe(7);
    });

    it("sin pagos ni alertas no hay avisos", () => {
        const agenda = buildAgenda(summaryWith([]), 30, true, day);
        expect(agenda).toMatchObject({ rows: [], notices: [], noticeCount: 0, incomplete: false });
    });

    it("con 50 pagos y truncado marca la lista como incompleta cuando la ventana llega más lejos", () => {
        const items = Array.from({ length: 50 }, (_, index) => recurring(`r${String(index)}`, "2026-12-30", 18));
        const summary = emptySummary({ upcoming: { windowDays: 30, truncated: true, items } });
        expect(buildAgenda(summary, 30, true, day).incomplete).toBe(true);
        expect(buildAgenda(summary, 7, true, day).incomplete).toBe(false);
    });

    it("los importes y fechas negativos o nulos no rompen: un pago sin fecha no es urgente", () => {
        const agenda = buildAgenda(
            summaryWith([recurring("x", "2026-12-14", 2, { dueDate: null, daysUntilDue: null, amountInCents: -500 })]),
            30,
            true,
            day,
        );
        expect(agenda.rows[0]).toMatchObject({ urgent: false, amountInCents: -500, due: null });
    });
});
