import { account, creditAccount } from "../account-fixtures";
import {
    buildCutoffRows,
    buildPaymentBody,
    canPayRow,
    cutOffBadge,
    cycleNav,
    cycleStatusMeta,
    datePairs,
    isUnknownResult,
    maxPayable,
    movementNames,
    postingBadges,
    projectedMeta,
} from "./cutoff-model";
import {
    cardPaymentMovement,
    cutoff,
    cutoffOverdue,
    cutoffSettled,
    cutoffWithStatement,
    cycleView,
    installmentItem,
    movement,
    NOMINA_ID,
    PURCHASE_ID,
    RECURRING_ID,
    recurringItem,
    VISA_ID,
} from "./cutoff-fixtures";
import { ApiError } from "@app/core/api";

const TODAY = "2026-12-14";
const CTX = { now: new Date("2026-12-14T18:00:00Z"), timeZone: "America/Mexico_City" };

describe("buildCutoffRows", () => {
    it("con el sondeo arma la fila de la Visa con deuda, mensualidades, uso y fecha límite", () => {
        const { timeline, noCut } = buildCutoffRows([cutoff()], [creditAccount({ id: VISA_ID })], TODAY);
        expect(noCut).toEqual([]);
        expect(timeline).toHaveLength(1);
        expect(timeline[0]).toMatchObject({
            id: VISA_ID,
            name: "Visa",
            chargedInCents: 88_000,
            favorInCents: 0,
            installmentsDueInCents: 50_000,
            usage: 22,
        });
        expect(timeline[0].dates).toEqual({
            pending: null,
            open: { cutOff: "2026-12-15", dueDate: "2027-01-04", days: 21 },
            deadline: "2027-01-04",
        });
    });

    it("descarta las filas de débito con corte que devuelve la API", () => {
        const debit = cutoff({ accountId: NOMINA_ID, name: "Nomina", type: "DEBIT" });
        expect(buildCutoffRows([debit, cutoff()], [], TODAY).timeline.map((row) => row.name)).toEqual(["Visa"]);
    });

    it("manda la tarjeta sin corte a noCut con su deuda cargada y conserva el orden de la API", () => {
        const a = cutoff({ accountId: "a", name: "Zeta" });
        const b = cutoff({ accountId: "b", name: "Alfa" });
        const sinCorte = creditAccount({ id: "c", name: "Oro", cutOffDay: null, balanceInCents: 31_000 });
        const { timeline, noCut } = buildCutoffRows([a, b], [sinCorte, account({ id: "d" })], TODAY);
        expect(timeline.map((row) => row.name)).toEqual(["Zeta", "Alfa"]);
        expect(noCut).toEqual([{ id: "c", name: "Oro", chargedInCents: 31_000 }]);
    });

    it("sin lista de cuentas no hay sección sin corte", () => {
        expect(buildCutoffRows([cutoff()], null, TODAY).noCut).toEqual([]);
    });

    it("el saldo a favor se separa de la deuda", () => {
        const [row] = buildCutoffRows([cutoff({ balanceInCents: -12_000 })], [], TODAY).timeline;
        expect(row).toMatchObject({ chargedInCents: 0, favorInCents: 12_000 });
        expect(canPayRow(row)).toBe(false);
    });

    it("caso base: corte 18, pago a 10 días, hoy 19 dic: estado cerrado el 18 dic con pago 28 dic y ciclo abierto con corte 18 ene y pago 28 ene", () => {
        const base = cutoff({
            cutOffDay: 18,
            paymentDueDays: 10,
            nextCutOffDate: "2027-01-18",
            currentPaymentDueDate: "2026-12-28",
            daysUntilPaymentDue: 9,
            nextPaymentDueDate: "2027-01-28",
        });
        const { dates } = buildCutoffRows([base], [], "2026-12-19").timeline[0];
        expect(dates.pending).toEqual({ statementCutOff: "2026-12-18", dueDate: "2026-12-28", days: 9 });
        expect(dates.open).toEqual({ cutOff: "2027-01-18", dueDate: "2027-01-28", days: 40 });
        expect(dates.deadline).toBe("2026-12-28");
        expect(datePairs(dates).map((pair) => [pair.kind, pair.cutOff, pair.dueDate])).toEqual([
            ["closed", "2026-12-18", "2026-12-28"],
            ["open", "2027-01-18", "2027-01-28"],
        ]);
    });

    it("sin pago pendiente solo queda el par del ciclo abierto", () => {
        const dates = buildCutoffRows([cutoff()], [], TODAY).timeline[0].dates;
        expect(datePairs(dates).map((pair) => pair.kind)).toEqual(["open"]);
        expect(datePairs(dates)[0].due).toMatchObject({ tone: "neutral" });
    });

    it("con el estado por pagar el par cerrado sale del estado: su corte y su fecha límite", () => {
        const { dates } = buildCutoffRows([cutoffWithStatement()], [], TODAY).timeline[0];
        expect(dates.pending).toEqual({ statementCutOff: "2026-12-10", dueDate: "2026-12-18", days: 6 });
        expect(datePairs(dates).map((pair) => [pair.kind, pair.cutOff, pair.dueDate])).toEqual([
            ["closed", "2026-12-10", "2026-12-18"],
            ["open", "2026-12-15", "2027-01-04"],
        ]);
    });

    it("con el estado cerrado en cero no hay par cerrado aunque la tarjeta tenga deuda cargada, y «Pagar» sigue la deuda cargada", () => {
        const [row] = buildCutoffRows([cutoffSettled()], [], TODAY).timeline;
        expect(row.dates.pending).toBeNull();
        expect(datePairs(row.dates).map((pair) => pair.kind)).toEqual(["open"]);
        expect(row.chargedInCents).toBe(182_483);
        expect(canPayRow(row)).toBe(true);
    });

    it("con el estado vencido el par cerrado trae los días negativos y el tono de error", () => {
        const [row] = buildCutoffRows([cutoffOverdue()], [], TODAY).timeline;
        expect(row.dates.pending).toMatchObject({ dueDate: "2026-12-08", days: -4 });
        expect(datePairs(row.dates)[0].due).toMatchObject({ tone: "error" });
    });

    it("sin paymentDueDays no hay fecha límite ni pares", () => {
        const row = buildCutoffRows(
            [cutoff({ paymentDueDays: null, nextPaymentDueDate: null, currentPaymentDueDate: null })],
            [],
            TODAY,
        ).timeline[0];
        expect(row.dates).toEqual({ pending: null, open: null, deadline: null });
        expect(datePairs(row.dates)).toEqual([]);
        expect(row.paymentDueDays).toBeNull();
    });
});

describe("cutOffBadge", () => {
    it.each([
        [0, "Hoy", "warning", "notifications_active"],
        [1, "Mañana", "warning", "notifications_active"],
        [3, "Faltan 3 días", "warning", "notifications_active"],
        [4, "Faltan 4 días", "neutral", "calendar_today"],
    ])("a %i días: %s con tono %s", (days, text, tone, icon) => {
        expect(cutOffBadge(days)).toEqual({ text, tone, icon });
    });
});

describe("ciclo", () => {
    it("cycleStatusMeta mapea cada estado a texto, tono e icono", () => {
        expect(cycleStatusMeta("CLOSED")).toEqual({ label: "Cerrado", tone: "neutral", icon: "lock" });
        expect(cycleStatusMeta("CURRENT")).toEqual({ label: "En curso", tone: "info", icon: "schedule" });
        expect(cycleStatusMeta("FUTURE")).toEqual({ label: "Proyectado", tone: "warning", icon: "upcoming" });
    });

    it("cycleNav copia previous y next y deja null en los extremos", () => {
        expect(cycleNav(cycleView())).toEqual({ previous: "2026-11-15", next: "2027-01-15" });
        expect(cycleNav(cycleView({ previous: null, next: null }))).toEqual({ previous: null, next: null });
    });

    it("movementNames junta origen y destino de cada movimiento", () => {
        const names = movementNames([movement(), cardPaymentMovement()]);
        expect(names.get(VISA_ID)).toBe("Visa");
        expect(names.get(NOMINA_ID)).toBe("Nomina");
        expect(names.size).toBe(2);
    });

    it("postingBadges cubre las cuatro combinaciones", () => {
        const base = movement().posting;
        expect(postingBadges(base, CTX)).toEqual([]);
        expect(postingBadges({ ...base, status: "IN_PROCESS", postedDate: "2026-12-16" }, CTX)).toEqual([
            { text: "En proceso", tone: "warning", icon: "schedule" },
        ]);
        expect(postingBadges({ ...base, postedDate: "2026-12-12" }, CTX)).toEqual([
            { text: "Asentado el 12 dic", tone: "info" },
        ]);
        const shifted = {
            ...base,
            postedDate: "2026-12-16",
            statement: {
                paymentDueDate: null,
                paidDateCutOffDate: "2026-12-15",
                cutOffDate: "2027-01-15",
                shiftedToNextCycle: true,
            },
        };
        expect(postingBadges(shifted, CTX).map((badge) => badge.text)).toEqual([
            "Asentado el 16 dic",
            "Cuenta al ciclo del 15 ene 2027",
        ]);
    });

    it("projectedMeta: mensualidad y recurrente con su enlace y el estado del recurrente", () => {
        expect(projectedMeta(installmentItem())).toEqual({
            icon: "event_repeat",
            label: "Mensualidad 1 de 6",
            badge: null,
            link: ["/tarjetas", PURCHASE_ID],
            linkText: "Ver compra",
        });
        expect(projectedMeta(recurringItem())).toMatchObject({
            icon: "autorenew",
            label: "Pago recurrente",
            link: ["/pagos-recurrentes", RECURRING_ID],
            linkText: "Ver pago",
            badge: { text: "Por confirmar", tone: "neutral" },
        });
        expect(projectedMeta(recurringItem({ occurrenceStatus: "OVERDUE" })).badge).toEqual({
            text: "Vencido",
            tone: "error",
        });
    });
});

describe("pago", () => {
    it("maxPayable es la deuda cargada y nunca negativa", () => {
        expect(maxPayable({ balanceInCents: 88_000 })).toBe(88_000);
        expect(maxPayable({ balanceInCents: -500 })).toBe(0);
    });

    it("buildPaymentBody convierte a centavos y omite descripción y fecha por defecto", () => {
        const now = new Date("2026-12-14T18:00:00Z");
        const zone = "America/Mexico_City";
        const value = { originId: NOMINA_ID, amount: "1,250.50", date: "2026-12-14", description: "  " };
        expect(buildPaymentBody(value, now, zone)).toEqual({ sourceAccountId: NOMINA_ID, amountInCents: 125_050 });
    });

    it("buildPaymentBody lleva la descripción recortada y la fecha con mediodía civil si no es hoy", () => {
        const now = new Date("2026-12-14T18:00:00Z");
        const body = buildPaymentBody(
            { originId: NOMINA_ID, amount: "10", date: "2026-12-20", description: " Parcial " },
            now,
            "America/Mexico_City",
        );
        expect(body).toMatchObject({ sourceAccountId: NOMINA_ID, amountInCents: 1000, description: "Parcial" });
        expect(body.date).toBe("2026-12-20T12:00:00-06:00");
    });

    it("buildPaymentBody rechaza un monto no válido", () => {
        expect(() =>
            buildPaymentBody({ originId: "x", amount: "abc", date: "2026-12-14", description: "" }, new Date(), "UTC"),
        ).toThrow(RangeError);
    });

    it("isUnknownResult es verdadero con red, error inesperado y 5xx, y falso con 429 y 4xx", () => {
        const make = (status: number, code: ConstructorParameters<typeof ApiError>[1]) =>
            new ApiError(status, code, "x");
        expect(isUnknownResult(make(0, "network_error"))).toBe(true);
        expect(isUnknownResult(make(0, "unexpected_error"))).toBe(true);
        expect(isUnknownResult(make(500, "internal_server_error"))).toBe(true);
        expect(isUnknownResult(make(429, "too_many_requests"))).toBe(false);
        expect(isUnknownResult(make(409, "conflict"))).toBe(false);
    });
});
