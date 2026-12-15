import { account, creditAccount } from "../account-fixtures";
import {
    confirmation,
    confirmedOccurrence,
    INTERNET_ID,
    occurrence,
    payment,
    posting,
    seguro,
    VISA_ID,
} from "./recurring-fixtures";
import {
    accountMap,
    adjustSchedule,
    applyStatusFilter,
    buildConfirmBody,
    buildFixBody,
    buildPaymentBody,
    canViewCycle,
    confirmableOccurrences,
    confirmWindows,
    daysInMonthOf,
    daysUntil,
    defaultPostedDate,
    describeSchedule,
    detailWindow,
    dueView,
    emptyPaymentForm,
    groupByDay,
    groupByMonth,
    isAllowedMonth,
    isConfirmable,
    limitReached,
    monthWindow,
    nameOfAccount,
    overdueWindow,
    payDayBounds,
    paymentToFormValue,
    postedRangeError,
    previewAfter,
    resultFromConfirmation,
    rowBadges,
    shiftMonth,
    statusBadge,
    type PaymentFormValue,
} from "./recurring-model";

const TODAY = "2026-12-14";
const CTX = { now: new Date("2026-12-14T18:00:00Z"), timeZone: "America/Mexico_City" };

describe("describeSchedule", () => {
    it.each([
        [{ frequency: "WEEKLY", payDay: 1, payMonth: null }, "Cada lunes"],
        [{ frequency: "WEEKLY", payDay: 4, payMonth: null }, "Cada jueves"],
        [{ frequency: "WEEKLY", payDay: 7, payMonth: null }, "Cada domingo"],
        [{ frequency: "MONTHLY", payDay: 1, payMonth: null }, "El día 1 de cada mes"],
        [{ frequency: "MONTHLY", payDay: 12, payMonth: null }, "El día 12 de cada mes"],
        [
            { frequency: "MONTHLY", payDay: 29, payMonth: null },
            "El día 29 de cada mes o el último día si el mes es más corto",
        ],
        [
            { frequency: "MONTHLY", payDay: 31, payMonth: null },
            "El día 31 de cada mes o el último día si el mes es más corto",
        ],
        [{ frequency: "YEARLY", payDay: 15, payMonth: 8 }, "Cada 15 de agosto"],
        [{ frequency: "YEARLY", payDay: 29, payMonth: 2 }, "Cada 29 de febrero (el 28 en años no bisiestos)"],
    ] as const)("%j se describe como «%s»", (schedule, text) => {
        expect(describeSchedule(schedule)).toBe(text);
    });
});

describe("límites de día", () => {
    it.each([
        ["WEEKLY", null, 7],
        ["MONTHLY", null, 31],
        ["YEARLY", 1, 31],
        ["YEARLY", 2, 29],
        ["YEARLY", 4, 30],
        ["YEARLY", null, 31],
    ] as const)("%s con mes %s admite hasta el %i", (frequency, month, max) => {
        expect(payDayBounds(frequency, month)).toEqual({ min: 1, max });
    });

    it("febrero tiene 29 días para admitir el 29 de febrero que acepta el servidor", () => {
        expect(daysInMonthOf(2)).toBe(29);
        expect(daysInMonthOf(12)).toBe(31);
    });

    it.each([
        [99, false],
        [100, true],
        [101, true],
    ])("el tope de 100 pagos con total %i: %s", (total, reached) => {
        expect(limitReached(total)).toBe(reached);
    });
});

describe("ventanas de fechas", () => {
    it.each([
        ["2026-12", "2026-12-01", "2027-01-01"],
        ["2027-01", "2027-01-01", "2027-02-01"],
        ["2028-02", "2028-02-01", "2028-03-01"],
    ])("monthWindow(%s) es [%s, %s)", (month, from, to) => {
        expect(monthWindow(month)).toEqual({ from, to });
    });

    it.each([
        ["2026-12", 1, "2027-01"],
        ["2026-12", -1, "2026-11"],
        ["2026-12", 12, "2027-12"],
        ["2026-12", -12, "2025-12"],
        ["2026-12", 13, null],
        ["2026-12", -13, null],
        ["2027-12", 1, null],
        ["2026-01", -1, "2025-12"],
    ])("shiftMonth(%s, %i) da %s dentro de ±12 meses del mes actual", (month, delta, expected) => {
        expect(shiftMonth(month, delta, TODAY)).toBe(expected);
    });

    it("isAllowedMonth rechaza formato inválido y meses fuera de ±12", () => {
        expect(isAllowedMonth("2026-12", TODAY)).toBe(true);
        expect(isAllowedMonth("2027-12", TODAY)).toBe(true);
        expect(isAllowedMonth("2028-01", TODAY)).toBe(false);
        expect(isAllowedMonth("2026-13", TODAY)).toBe(false);
        expect(isAllowedMonth("2026-1", TODAY)).toBe(false);
        expect(isAllowedMonth("abc", TODAY)).toBe(false);
    });

    it("overdueWindow mira 92 días atrás hasta hoy", () => {
        expect(overdueWindow(TODAY)).toEqual({ from: "2026-09-13", to: TODAY });
    });

    it("detailWindow abarca 366 días exactos desde hoy menos 90", () => {
        const { from, to } = detailWindow(TODAY);
        expect(from).toBe("2026-09-15");
        expect(to).toBe("2027-09-16");
        expect((Date.parse(to) - Date.parse(from)) / 86_400_000).toBe(366);
    });

    it("confirmWindows suma el día pedido solo si es anterior a la ventana", () => {
        expect(confirmWindows(TODAY, null)).toEqual([{ from: "2026-09-13", to: "2026-12-15" }]);
        expect(confirmWindows(TODAY, "2026-10-01")).toEqual([{ from: "2026-09-13", to: "2026-12-15" }]);
        expect(confirmWindows(TODAY, "2026-06-01")).toEqual([
            { from: "2026-09-13", to: "2026-12-15" },
            { from: "2026-06-01", to: "2026-06-02" },
        ]);
    });

    it.each([
        ["2026-12-13", -1],
        ["2026-12-14", 0],
        ["2026-12-15", 1],
        ["2027-01-23", 40],
    ])("daysUntil(%s) es %i", (date, days) => {
        expect(daysUntil(date, TODAY)).toBe(days);
    });

    it("dueView usa los textos del tablero: hoy, mañana, en N días y hace N días", () => {
        expect(dueView("2026-12-14", TODAY)?.text).toBe("Hoy");
        expect(dueView("2026-12-15", TODAY)).toEqual({ text: "Mañana", tone: "warning" });
        expect(dueView("2026-12-17", TODAY)).toEqual({ text: "En 3 días", tone: "warning" });
        expect(dueView("2026-12-18", TODAY)).toEqual({ text: "En 4 días", tone: "neutral" });
        expect(dueView("2026-12-12", TODAY)).toEqual({ text: "Venció hace 2 días", tone: "error" });
    });
});

describe("ocurrencias confirmables", () => {
    const overdue = occurrence({ date: "2026-12-12", status: "OVERDUE" });
    const next = occurrence({ date: "2027-01-12", status: "UPCOMING" });
    const far = occurrence({ date: "2027-02-12", status: "UPCOMING" });
    const done = confirmedOccurrence({ date: "2026-11-12" });

    it("isConfirmable: vencida y próxima sí; lejana y confirmada no", () => {
        expect(isConfirmable(overdue, "2027-01-12")).toBe(true);
        expect(isConfirmable(next, "2027-01-12")).toBe(true);
        expect(isConfirmable(far, "2027-01-12")).toBe(false);
        expect(isConfirmable(done, "2027-01-12")).toBe(false);
    });

    it("confirmableOccurrences une las vencidas con la próxima del pago, en orden", () => {
        const result = confirmableOccurrences([far, done, overdue], payment());
        expect(result.map((item) => [item.date, item.status])).toEqual([
            ["2026-12-12", "OVERDUE"],
            ["2027-01-12", "UPCOMING"],
        ]);
        expect(result[1]).toMatchObject({ paymentId: INTERNET_ID, amountInCents: 59_900, movementId: null });
    });

    it("no duplica la próxima si ya viene en la lista", () => {
        const result = confirmableOccurrences([next, overdue], payment());
        expect(result.filter((item) => item.date === "2027-01-12")).toHaveLength(1);
        expect(result[1]).toBe(next);
    });

    it("sin vencidas queda solo la próxima", () => {
        expect(confirmableOccurrences([], payment()).map((item) => item.date)).toEqual(["2027-01-12"]);
    });
});

describe("agrupación y filtro", () => {
    const items = [
        confirmedOccurrence({ date: "2026-12-12" }),
        occurrence({ paymentId: "b", date: "2026-12-12", status: "OVERDUE" }),
        occurrence({ date: "2026-12-14" }),
    ];

    it("groupByDay agrupa por día conservando el orden y marca hoy", () => {
        const groups = groupByDay(items, TODAY);
        expect(groups.map((group) => [group.date, group.today, group.items.length])).toEqual([
            ["2026-12-12", false, 2],
            ["2026-12-14", true, 1],
        ]);
    });

    it("groupByMonth agrupa por mes con el día 1 como clave", () => {
        const groups = groupByMonth([...items, occurrence({ date: "2027-01-12" })]);
        expect(groups.map((group) => [group.date, group.items.length])).toEqual([
            ["2026-12-01", 3],
            ["2027-01-01", 1],
        ]);
    });

    it("applyStatusFilter: pendientes son vencidas y por confirmar; confirmados solo las confirmadas", () => {
        expect(applyStatusFilter(items, "todos")).toHaveLength(3);
        expect(applyStatusFilter(items, "pendientes").map((item) => item.status)).toEqual(["OVERDUE", "UPCOMING"]);
        expect(applyStatusFilter(items, "confirmados").map((item) => item.status)).toEqual(["CONFIRMED"]);
    });
});

describe("fecha de asiento", () => {
    it.each([
        ["2026-12-12", 4, "2026-12-16"],
        ["2026-12-29", 4, "2027-01-02"],
        ["2026-12-12", 0, "2026-12-12"],
    ])("defaultPostedDate(%s, %i) es %s", (paid, days, posted) => {
        expect(defaultPostedDate(paid, days)).toBe(posted);
    });

    it.each([
        ["2026-12-11", true],
        ["2026-12-12", false],
        ["2027-01-11", false],
        ["2027-01-12", true],
        ["no", true],
    ])("postedRangeError con asiento %s (pago el 2026-12-12) marca error: %s", (posted, error) => {
        const message = postedRangeError("2026-12-12", posted);
        expect(message !== null).toBe(error);
    });

    it("el mensaje del rango es el del spec", () => {
        expect(postedRangeError("2026-12-12", "2026-12-11")).toBe(
            "La fecha de asiento no puede ser anterior a la de pago ni pasar de 30 días después.",
        );
    });
});

describe("previewAfter", () => {
    it("débito y efectivo restan del saldo; crédito, del crédito disponible", () => {
        expect(previewAfter(account({ balanceInCents: 100_000 }), 59_900)).toEqual({ kind: "balance", after: 40_100 });
        expect(previewAfter(account({ type: "CASH", balanceInCents: 100_000 }), 59_900)).toEqual({
            kind: "balance",
            after: 40_100,
        });
        expect(previewAfter(creditAccount({ availableCreditInCents: 1_940_100 }), 59_900)).toEqual({
            kind: "credit",
            after: 1_880_200,
        });
    });

    it("puede quedar negativa y no se bloquea", () => {
        expect(previewAfter(account({ balanceInCents: 10_000 }), 59_900)?.after).toBe(-49_900);
    });

    it.each([null, 0, -5, 1.5])("un monto %s no genera vista previa", (amount) => {
        expect(previewAfter(account(), amount)).toBeNull();
    });
});

describe("cuerpos", () => {
    const base: PaymentFormValue = {
        ...emptyPaymentForm(TODAY),
        name: "  Internet ",
        amount: "599.00",
        monthDay: 12,
        accountId: VISA_ID,
        category: "UTILITIES",
        processingDays: 4,
        startDate: "2026-12-01",
    };

    it("alta mensual: sin payMonth, con categoría, demora y fecha de inicio", () => {
        expect(buildPaymentBody(base)).toEqual({
            name: "Internet",
            amountInCents: 59_900,
            frequency: "MONTHLY",
            payDay: 12,
            accountId: VISA_ID,
            category: "UTILITIES",
            processingDays: 4,
            startDate: "2026-12-01",
        });
    });

    it("semanal toma el día de la semana (1 a 7) y no envía mes", () => {
        const body = buildPaymentBody({ ...base, frequency: "WEEKLY", weekday: "7", monthDay: 20 });
        expect(body.payDay).toBe(7);
        expect("payMonth" in body).toBe(false);
    });

    it("anual envía payMonth y sin categoría manda null", () => {
        const body = buildPaymentBody({ ...base, frequency: "YEARLY", month: "2", monthDay: 29, category: "" });
        expect(body).toMatchObject({ frequency: "YEARLY", payMonth: 2, payDay: 29, category: null });
    });

    it("un monto no válido es un error de programación", () => {
        expect(() => buildPaymentBody({ ...base, amount: "0" })).toThrow(RangeError);
    });

    const confirm = {
        occurrenceDate: "2026-12-12",
        amount: "599.00",
        paidDate: "2026-12-14",
        postedDate: "2026-12-18",
        description: "",
    };

    it("con pago hoy omite paidAt y siempre manda postedDate", () => {
        expect(buildConfirmBody(confirm, CTX.now, CTX.timeZone)).toEqual({
            occurrenceDate: "2026-12-12",
            amountInCents: 59_900,
            postedDate: "2026-12-18",
        });
    });

    it("con pago pasado manda paidAt a mediodía civil con zona", () => {
        const body = buildConfirmBody({ ...confirm, paidDate: "2026-12-12" }, CTX.now, CTX.timeZone);
        expect(body.paidAt).toBe("2026-12-12T12:00:00-06:00");
        expect(body.postedDate).toBe("2026-12-18");
    });

    it("la descripción solo viaja si se escribió", () => {
        expect(buildConfirmBody({ ...confirm, description: "  Enero " }, CTX.now, CTX.timeZone).description).toBe(
            "Enero",
        );
        expect("description" in buildConfirmBody({ ...confirm, description: "  " }, CTX.now, CTX.timeZone)).toBe(false);
    });

    it("paymentToFormValue y buildPaymentBody se invierten sin perder datos", () => {
        const original = seguro();
        const body = buildPaymentBody(paymentToFormValue(original));
        expect(body).toMatchObject({
            name: "Seguro",
            amountInCents: 1_250_000,
            frequency: "YEARLY",
            payDay: 29,
            payMonth: 2,
            category: "OTHER",
        });
    });

    it("buildFixBody conserva el movimiento y solo cambia postedDate", () => {
        const movement = confirmation().movement;
        expect(buildFixBody(movement, "2026-12-12")).toEqual({
            type: "EXPENSE",
            amountInCents: 59_900,
            accountId: VISA_ID,
            description: "Internet",
            date: "2026-12-12T18:00:00.000Z",
            category: "UTILITIES",
            postedDate: "2026-12-12",
        });
    });
});

describe("adjustSchedule", () => {
    const form = emptyPaymentForm(TODAY);

    it("acota el día al máximo del mes en anual", () => {
        expect(adjustSchedule({ ...form, frequency: "YEARLY", month: "2", monthDay: 31 }).monthDay).toBe(29);
        expect(adjustSchedule({ ...form, frequency: "YEARLY", month: "4", monthDay: 31 }).monthDay).toBe(30);
    });

    it("devuelve el mismo objeto si no hay nada que ajustar", () => {
        const value = { ...form, frequency: "YEARLY" as const, month: "1", monthDay: 31 };
        expect(adjustSchedule(value)).toBe(value);
        const weekly = { ...form, frequency: "WEEKLY" as const, monthDay: 99 };
        expect(adjustSchedule(weekly)).toBe(weekly);
    });
});

describe("insignias de fila", () => {
    it("el estado va con texto y tono", () => {
        expect(statusBadge("CONFIRMED")).toMatchObject({ text: "Confirmado", tone: "success" });
        expect(statusBadge("OVERDUE")).toMatchObject({ text: "Vencido", tone: "error" });
        expect(statusBadge("UPCOMING")).toMatchObject({ text: "Por confirmar", tone: "neutral" });
    });

    it("confirmada en proceso y pasada al ciclo siguiente: estado, «En proceso» y «Cuenta al ciclo del …»", () => {
        expect(rowBadges(confirmedOccurrence(), CTX).map((badge) => badge.text)).toEqual([
            "Confirmado",
            "En proceso",
            "Cuenta al ciclo del 15 ene 2027",
        ]);
    });

    it("confirmada asentada con demora ya cumplida: «Asentado el …»", () => {
        const item = confirmedOccurrence({
            posting: posting({
                status: "POSTED",
                postedDate: "2026-12-16",
                statement: {
                    cutOffDate: "2026-12-15",
                    paymentDueDate: null,
                    paidDateCutOffDate: "2026-12-15",
                    shiftedToNextCycle: false,
                },
            }),
        });
        expect(rowBadges(item, CTX).map((badge) => badge.text)).toEqual(["Confirmado", "Asentado el 16 dic"]);
    });

    it("confirmada sin demora: solo el estado", () => {
        const item = confirmedOccurrence({
            posting: posting({ status: "POSTED", postedDate: "2026-12-12", statement: null }),
        });
        expect(rowBadges(item, CTX).map((badge) => badge.text)).toEqual(["Confirmado"]);
    });

    it("por confirmar y vencida no llevan insignias de asiento", () => {
        expect(rowBadges(occurrence(), CTX)).toHaveLength(1);
        expect(rowBadges(occurrence({ status: "OVERDUE" }), CTX).map((badge) => badge.text)).toEqual(["Vencido"]);
    });
});

describe("otros", () => {
    it("resultFromConfirmation toma monto, asiento y cifras de la respuesta", () => {
        expect(resultFromConfirmation(confirmation(), "2026-12-12")).toMatchObject({
            amountInCents: 59_900,
            accountId: VISA_ID,
            figures: { balanceInCents: 59_900, availableCreditInCents: 1_940_100 },
            occurrenceDate: "2026-12-12",
            recovered: false,
        });
    });

    it("canViewCycle solo con ciclo calculado", () => {
        expect(canViewCycle(posting())).toBe(true);
        expect(canViewCycle(posting({ statement: null }))).toBe(false);
        expect(canViewCycle(null)).toBe(false);
    });

    it("nameOfAccount sustituye una cuenta ausente", () => {
        const map = accountMap([account({ id: VISA_ID, name: "Visa" })]);
        expect(nameOfAccount(map, VISA_ID)).toBe("Visa");
        expect(nameOfAccount(map, "otra")).toBe("Cuenta no disponible");
        expect(nameOfAccount(null, VISA_ID)).toBe("Cuenta no disponible");
    });
});
