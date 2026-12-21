import { formatDate, setFormat } from "@app/shared";
import {
    card,
    concepts,
    emptySummary,
    fullSummary,
    overdueCard,
    payableCard,
    settledCard,
    upcoming,
    VISA,
} from "./dashboard-fixtures";
import {
    buildAlerts,
    conceptsToShow,
    describeDue,
    formatClock,
    groupDebtItems,
    isEmptyBoard,
    monthLabel,
    parseDays,
    paymentLink,
    usagePercentOf,
} from "./dashboard-model";
import { DASHBOARD_TEXTS } from "./dashboard-texts";

describe("describeDue", () => {
    it.each([
        [0, "Hoy", "warning"],
        [1, "Mañana", "warning"],
        [3, "En 3 días", "warning"],
        [4, "En 4 días", "neutral"],
        [30, "En 30 días", "neutral"],
        [-1, "Venció hace 1 día", "error"],
        [-5, "Venció hace 5 días", "error"],
    ])("%i días -> «%s» con tono %s", (days, text, tone) => {
        expect(describeDue(days)).toEqual({ text, tone });
    });

    it("sin días devuelve null", () => {
        expect(describeDue(null)).toBeNull();
    });
});

describe("conceptsToShow", () => {
    const byConcept = concepts({
        LOAN: { iOweInCents: 10_000, owedToMeInCents: 0, lineCount: 1 },
        HOUSEHOLD_EXPENSE: { iOweInCents: 60_000, owedToMeInCents: 5_000, lineCount: 3 },
        PERSONAL_DEBT: { owedToMeInCents: 30_000, lineCount: 2 },
    });

    it("en «owes» omite importes 0 y ordena por importe descendente", () => {
        expect(conceptsToShow(byConcept, "owes").map((item) => [item.label, item.cents, item.lineCount])).toEqual([
            ["Gasto del hogar", 60_000, 3],
            ["Préstamo", 10_000, 1],
        ]);
    });

    it("en «owed» usa lo que te deben", () => {
        expect(conceptsToShow(byConcept, "owed").map((item) => [item.concept, item.cents])).toEqual([
            ["PERSONAL_DEBT", 30_000],
            ["HOUSEHOLD_EXPENSE", 5_000],
        ]);
    });

    it("sin importes devuelve una lista vacía", () => {
        expect(conceptsToShow(concepts(), "owes")).toEqual([]);
    });
});

describe("groupDebtItems: sourceId para enlazar", () => {
    it("solo las filas CARD_PAYMENT exponen su sourceId", () => {
        const rows = groupDebtItems([
            upcoming({ sourceId: "c1" }),
            upcoming({ kind: "INSTALLMENT", sourceId: "i1" }),
            upcoming({ kind: "DEBT", sourceId: "d1", dueDate: null, daysUntilDue: null }),
        ]);
        expect(rows.map((row) => row.sourceId)).toEqual(["c1", null, null]);
    });
});

describe("groupDebtItems", () => {
    const debt = (sourceId: string, name: string, amount: number) =>
        upcoming({
            kind: "DEBT",
            sourceId,
            accountId: null,
            accountName: null,
            description: name,
            dueDate: null,
            daysUntilDue: null,
            amountInCents: amount,
        });

    it("tres pagos del hogar A y dos del B dan dos filas con suma y conteo, al final y sin fecha", () => {
        const rows = groupDebtItems([
            debt("a", "Casa", 10_000),
            upcoming({ description: "Visa" }),
            debt("b", "Depa", 5_000),
            debt("a", "Casa", 20_000),
            debt("a", "Casa", 30_000),
            debt("b", "Depa", 7_000),
        ]);
        expect(rows.map((row) => row.kind)).toEqual(["CARD_PAYMENT", "DEBT", "DEBT"]);
        expect(rows.slice(1).map((row) => [row.title, row.amountInCents, row.payments, row.dueDate])).toEqual([
            ["Pagos pendientes en Casa", 60_000, 3, null],
            ["Pagos pendientes en Depa", 12_000, 2, null],
        ]);
    });

    it("sin deudas devuelve las mismas filas en el mismo orden y sin conteo de pagos", () => {
        const items = [upcoming({ description: "Uno" }), upcoming({ kind: "INSTALLMENT", description: "Dos" })];
        const rows = groupDebtItems(items);
        expect(rows.map((row) => row.title)).toEqual(["Uno", "Dos"]);
        expect(rows.every((row) => row.payments === null)).toBe(true);
    });

    it("conserva la mensualidad y el estado de vencido de las filas con fecha", () => {
        const [row] = groupDebtItems([
            upcoming({
                kind: "INSTALLMENT",
                overdue: true,
                daysUntilDue: -2,
                installmentNumber: 3,
                totalInstallments: 12,
            }),
        ]);
        expect(row).toMatchObject({ overdue: true, daysUntilDue: -2, installmentNumber: 3, totalInstallments: 12 });
    });

    it("una sola fila de deuda por pago cuenta «1 pago»", () => {
        const [row] = groupDebtItems([debt("a", "Casa", 60_000)]);
        expect(row.payments).toBe(1);
        expect(DASHBOARD_TEXTS.debtPayments(row.payments ?? 0)).toBe("1 pago");
    });
});

describe("buildAlerts", () => {
    const withUpcoming = (...items: ReturnType<typeof upcoming>[]) =>
        emptySummary({ upcoming: { windowDays: 30, truncated: false, items } });

    it("sin alertas la lista queda vacía", () => {
        expect(buildAlerts(emptySummary())).toEqual({ shown: [], hidden: 0 });
        expect(buildAlerts(withUpcoming(upcoming({ daysUntilDue: 4 }))).shown).toEqual([]);
    });

    it("un pago vencido dice «Tienes 1 pago vencido» con variante error", () => {
        const { shown } = buildAlerts(withUpcoming(upcoming({ overdue: true, daysUntilDue: -2 })));
        expect(shown.map((alert) => [alert.variant, alert.text])).toEqual([["error", "Tienes 1 pago vencido"]]);
    });

    it("dos vencidos se juntan en una alerta «2 pagos vencidos»", () => {
        const { shown } = buildAlerts(
            withUpcoming(
                upcoming({ overdue: true, daysUntilDue: -2 }),
                upcoming({ overdue: true, daysUntilDue: -9, description: "Otro" }),
            ),
        );
        expect(shown).toHaveLength(1);
        expect(shown[0].text).toBe("Tienes 2 pagos vencidos");
    });

    it.each([
        [0, "Visa vence hoy"],
        [1, "Visa vence mañana"],
        [3, "Visa vence en 3 días"],
    ])("un pago a %i días genera «%s»", (days, text) => {
        const { shown } = buildAlerts(withUpcoming(upcoming({ description: "Visa", daysUntilDue: days })));
        expect(shown.map((alert) => [alert.variant, alert.text])).toEqual([["warning", text]]);
    });

    it("un pago a 4 días no genera alerta", () => {
        expect(buildAlerts(withUpcoming(upcoming({ daysUntilDue: 4 }))).shown).toEqual([]);
    });

    it("las deudas sin fecha no generan alerta de vencimiento", () => {
        const debt = upcoming({ kind: "DEBT", dueDate: null, daysUntilDue: null, accountId: null, accountName: null });
        expect(buildAlerts(withUpcoming(debt)).shown).toEqual([]);
    });

    it("un corte a 2 días genera «Corte de Visa en 2 días» con variante info", () => {
        const summary = emptySummary({
            owes: { ...emptySummary().owes, cards: [card({ name: "Visa", daysUntilCutOff: 2 })] },
        });
        expect(buildAlerts(summary).shown.map((alert) => [alert.variant, alert.text])).toEqual([
            ["info", "Corte de Visa en 2 días"],
        ]);
    });

    it("un corte a 5 días o sin corte no genera alerta", () => {
        const summary = emptySummary({
            owes: {
                ...emptySummary().owes,
                cards: [card({ daysUntilCutOff: 5 }), card({ accountId: "otra", daysUntilCutOff: null })],
            },
        });
        expect(buildAlerts(summary).shown).toEqual([]);
    });

    it("`reconciled` falso agrega el aviso de saldos de hogares", () => {
        const { shown } = buildAlerts(emptySummary({ reconciled: false }));
        expect(shown.map((alert) => [alert.variant, alert.text])).toEqual([
            ["warning", "Algunos saldos de hogares podrían no estar al día; actualiza."],
        ]);
    });

    it("ordena vencidas primero, luego por días ascendentes y deja `reconciled` al final", () => {
        const summary = emptySummary({
            reconciled: false,
            owes: { ...emptySummary().owes, cards: [card({ name: "Visa", daysUntilCutOff: 1 })] },
            upcoming: {
                windowDays: 30,
                truncated: false,
                items: [
                    upcoming({ description: "Luz", daysUntilDue: 3 }),
                    upcoming({ description: "Renta", daysUntilDue: 0 }),
                    upcoming({ overdue: true, daysUntilDue: -1, description: "Agua" }),
                ],
            },
        });
        expect(buildAlerts(summary).shown.map((alert) => alert.text)).toEqual([
            "Tienes 1 pago vencido",
            "Renta vence hoy",
            "Corte de Visa mañana",
            "Luz vence en 3 días",
            "Algunos saldos de hogares podrían no estar al día; actualiza.",
        ]);
    });

    describe("enlaces", () => {
        const cutoffSummary = emptySummary({
            owes: { ...emptySummary().owes, cards: [card({ accountId: "c1", name: "Visa", daysUntilCutOff: 2 })] },
        });

        it("la alerta de corte lleva «Ver ciclo» a la tarjeta, con o sin permiso de escritura", () => {
            for (const canWrite of [true, false]) {
                expect(buildAlerts(cutoffSummary, canWrite).shown[0].link).toEqual({
                    commands: ["/cuentas", "c1"],
                    label: "Ver ciclo",
                    context: "Visa",
                });
            }
        });

        it("la alerta CARD_PAYMENT lleva «Pagar» con origen=inicio y, para un lector, «Ver cortes»", () => {
            const summary = withUpcoming(upcoming({ sourceId: "c1", accountName: "Visa", daysUntilDue: 1 }));
            expect(buildAlerts(summary, true).shown[0].link).toEqual({
                commands: ["/cortes", "c1", "pagar"],
                label: "Pagar",
                context: "Visa",
                queryParams: { origen: "inicio" },
            });
            expect(buildAlerts(summary, false).shown[0].link).toEqual({
                commands: ["/cuentas", "c1"],
                label: "Ver cortes",
                context: "Visa",
            });
        });

        it("la alerta de un pago recurrente lleva «Confirmar» con la ocurrencia y origen=inicio, y «Ver pago» para un lector", () => {
            const summary = withUpcoming(
                upcoming({
                    kind: "RECURRING_PAYMENT",
                    sourceId: "r1",
                    description: "Luz",
                    dueDate: "2026-12-14",
                    daysUntilDue: 2,
                }),
            );
            expect(buildAlerts(summary, true).shown[0].link).toEqual({
                commands: ["/pagos-recurrentes", "r1", "confirmar"],
                label: "Confirmar",
                context: "Luz",
                queryParams: { ocurrencia: "2026-12-14", origen: "inicio" },
            });
            expect(buildAlerts(summary, false).shown[0].link).toEqual({
                commands: ["/pagos-recurrentes", "r1"],
                label: "Ver pago",
                context: "Luz",
            });
        });

        it("la mensualidad no lleva enlace y el orden y el tope de 5 se conservan", () => {
            const items = [
                upcoming({ kind: "INSTALLMENT", daysUntilDue: 1, sourceId: "i" }),
                upcoming({ kind: "RECURRING_PAYMENT", daysUntilDue: 1, sourceId: "r" }),
                ...Array.from({ length: 6 }, (_, index) =>
                    upcoming({ sourceId: `p${String(index)}`, daysUntilDue: 2 }),
                ),
            ];
            const { shown, hidden } = buildAlerts(withUpcoming(...items), true);
            expect(shown).toHaveLength(5);
            expect(hidden).toBe(3);
            expect(shown[0].link).toBeUndefined();
            expect(shown[1].link?.label).toBe("Confirmar");
            expect(shown.slice(2).every((alert) => alert.link?.label === "Pagar")).toBe(true);
        });
    });

    it("con más de 5 alertas muestra 5 y cuenta las demás", () => {
        const items = Array.from({ length: 8 }, (_, index) =>
            upcoming({ description: `Pago ${String(index)}`, sourceId: `s${String(index)}`, daysUntilDue: 1 }),
        );
        const { shown, hidden } = buildAlerts(withUpcoming(...items));
        expect(shown).toHaveLength(5);
        expect(hidden).toBe(3);
    });

    it("cada alerta tiene un id distinto para animar su salida", () => {
        const items = [upcoming({ daysUntilDue: 1 }), upcoming({ daysUntilDue: 1 })];
        const { shown } = buildAlerts(withUpcoming(...items));
        expect(new Set(shown.map((alert) => alert.id)).size).toBe(2);
    });
});

describe("buildAlerts: pago de tarjeta con el estado al que pertenece la fecha", () => {
    const day = (iso: string) =>
        formatDate(iso, { now: new Date("2026-12-26T18:00:00Z"), timeZone: "America/Mexico_City" }, "day");

    it("con pago pendiente del estado cerrado nombra su corte: «estado cerrado el 18 dic»", () => {
        const summary = emptySummary({
            today: "2026-12-26",
            owes: {
                ...emptySummary().owes,
                cards: [
                    card({
                        name: "Visa Oro",
                        cutOffDay: 18,
                        paymentDueDays: 10,
                        currentPaymentDueDate: "2026-12-28",
                        daysUntilPaymentDue: 2,
                        nextCutOffDate: "2027-01-18",
                        nextPaymentDueDate: "2027-01-28",
                        daysUntilCutOff: 23,
                    }),
                ],
            },
            upcoming: {
                windowDays: 30,
                truncated: false,
                items: [
                    upcoming({
                        accountName: "Visa Oro",
                        description: "Visa Oro",
                        dueDate: "2026-12-28",
                        daysUntilDue: 2,
                    }),
                ],
            },
        });
        const { shown } = buildAlerts(summary, true, day);
        expect(shown.map((alert) => alert.text)).toEqual([
            "Pago de Visa Oro, estado cerrado el 18 dic, vence en 2 días",
        ]);
    });

    it("sin pago pendiente nombra el ciclo abierto: «ciclo que cierra el 30 dic»", () => {
        const summary = emptySummary({
            today: "2026-12-29",
            owes: {
                ...emptySummary().owes,
                cards: [
                    card({
                        name: "Visa Oro",
                        cutOffDay: 30,
                        paymentDueDays: 1,
                        currentPaymentDueDate: null,
                        daysUntilPaymentDue: null,
                        nextCutOffDate: "2026-12-30",
                        nextPaymentDueDate: "2026-12-31",
                        daysUntilCutOff: 1,
                    }),
                ],
            },
            upcoming: {
                windowDays: 30,
                truncated: false,
                items: [
                    upcoming({
                        accountName: "Visa Oro",
                        description: "Visa Oro",
                        dueDate: "2026-12-31",
                        daysUntilDue: 2,
                    }),
                ],
            },
        });
        const texts = buildAlerts(summary, true, day).shown.map((alert) => alert.text);
        expect(texts).toContain("Pago de Visa Oro, ciclo que cierra el 30 dic, vence en 2 días");
    });

    it("con estado por pagar nombra el corte del estado cuya fecha límite coincide", () => {
        const summary = emptySummary({
            today: "2026-12-12",
            owes: {
                ...emptySummary().owes,
                cards: [payableCard({ name: "Visa Oro", daysUntilStatementDue: 2, daysUntilCutOff: 20 })],
            },
            upcoming: {
                windowDays: 30,
                truncated: false,
                items: [
                    upcoming({
                        accountName: "Visa Oro",
                        description: "Visa Oro",
                        dueDate: "2026-12-18",
                        daysUntilDue: 2,
                    }),
                ],
            },
        });
        const texts = buildAlerts(summary, true, day).shown.map((alert) => alert.text);
        expect(texts).toEqual(["Pago de Visa Oro, estado cerrado el 10 dic, vence en 2 días"]);
    });

    it("un estado vencido cuenta como pago vencido y no genera aviso de vencimiento próximo", () => {
        const summary = emptySummary({
            today: "2026-12-12",
            owes: { ...emptySummary().owes, cards: [overdueCard({ daysUntilCutOff: 20 })] },
            upcoming: {
                windowDays: 30,
                truncated: false,
                items: [
                    upcoming({
                        accountName: "Liverpool",
                        description: "Liverpool",
                        dueDate: "2026-12-08",
                        daysUntilDue: -4,
                        overdue: true,
                        amountInCents: 90_000,
                    }),
                ],
            },
        });
        const { shown } = buildAlerts(summary, true, day);
        expect(shown.map((alert) => [alert.id, alert.text])).toEqual([["overdue", "Tienes 1 pago vencido"]]);
    });

    it("una tarjeta con el estado en cero no aporta alertas de pago (el backend no emite el ítem)", () => {
        const summary = emptySummary({
            owes: { ...emptySummary().owes, cards: [settledCard({ daysUntilCutOff: 20 })] },
        });
        expect(buildAlerts(summary, true, day).shown).toEqual([]);
    });

    it("sin formateador de fechas o sin la tarjeta conserva el texto anterior", () => {
        const summary = emptySummary({
            upcoming: { windowDays: 30, truncated: false, items: [upcoming({ description: "Visa", daysUntilDue: 2 })] },
        });
        expect(buildAlerts(summary, true).shown[0].text).toBe("Visa vence en 2 días");
        expect(buildAlerts(summary, true, day).shown[0].text).toBe("Visa vence en 2 días");
    });

    it("paymentLink: confirmar con ocurrencia, pagar la tarjeta o solo ver cuando no se puede escribir", () => {
        const recurring = upcoming({
            kind: "RECURRING_PAYMENT",
            sourceId: "rec-1",
            description: "Internet",
            dueDate: "2026-12-14",
        });
        expect(paymentLink(recurring, true)).toMatchObject({
            commands: ["/pagos-recurrentes", "rec-1", "confirmar"],
            label: "Confirmar",
            queryParams: { ocurrencia: "2026-12-14", origen: "inicio" },
        });
        expect(paymentLink(recurring, false)?.label).toBe("Ver pago");
        const card = upcoming({ kind: "CARD_PAYMENT", sourceId: "card-1", accountName: "Visa" });
        expect(paymentLink(card, true)).toMatchObject({ commands: ["/cortes", "card-1", "pagar"], label: "Pagar" });
        expect(paymentLink(card, false)).toMatchObject({ commands: ["/cuentas", "card-1"], label: "Ver cortes" });
        expect(paymentLink(upcoming({ kind: "INSTALLMENT" }), true)).toBeUndefined();
    });
});

describe("monthLabel, formatClock, parseDays, usagePercentOf, isEmptyBoard", () => {
    it("el mes sale en texto largo", () => {
        expect(monthLabel("2026-12")).toBe("diciembre de 2026");
        expect(monthLabel("2027-01")).toBe("enero de 2027");
    });

    it("la hora de generación sale HH:mm en la zona de negocio", () => {
        expect(formatClock("2026-12-12T18:05:00.000Z", "America/Mexico_City")).toBe("12:05");
        expect(formatClock("2026-12-12T06:00:00.000Z", "America/Mexico_City")).toBe("00:00");
    });

    it.each([
        ["7", 7],
        ["30", 30],
        ["90", 90],
        ["45", 30],
        ["abc", 30],
        [null, 30],
    ])("`dias=%s` se interpreta como %i", (value, expected) => {
        expect(parseDays(value)).toBe(expected);
    });

    it("el uso del límite es un entero y nulo sin límite", () => {
        expect(usagePercentOf(250_000, 1_000_000)).toBe(25);
        expect(usagePercentOf(333_333, 1_000_000)).toBe(33);
        expect(usagePercentOf(100, null)).toBeNull();
        expect(usagePercentOf(100, 0)).toBeNull();
    });

    it("el tablero vacío solo lo es sin cuentas, deudas, pagos ni movimientos", () => {
        expect(isEmptyBoard(emptySummary())).toBe(true);
        expect(isEmptyBoard(fullSummary())).toBe(false);
        expect(
            isEmptyBoard(emptySummary({ upcoming: { windowDays: 30, truncated: false, items: [upcoming()] } })),
        ).toBe(false);
    });
});

describe("textos del tablero", () => {
    it("coinciden con el spec", () => {
        expect(DASHBOARD_TEXTS.greeting("Ana")).toBe("Hola, Ana");
        expect(DASHBOARD_TEXTS.updatedAt("12:05")).toBe("Actualizado a las 12:05");
        expect(DASHBOARD_TEXTS.owesMonthNote).toBe(
            "Lo que vence este mes: tarjetas con fecha límite en el mes o sin fecha, y lo que debes en hogares.",
        );
        expect(DASHBOARD_TEXTS.owesNote).toBe(
            "Este desglose reparte lo que debes en hogares por persona; no se suma otra vez.",
        );
        expect(DASHBOARD_TEXTS.balanceNote).toBe(
            "Lo que te deben hoy menos lo que vence este mes; es una cifra orientativa.",
        );
        expect(DASHBOARD_TEXTS.upcomingTruncated).toBe("Se muestran los primeros 50 pagos; acota la ventana.");
        expect(DASHBOARD_TEXTS.upcomingEmpty(7)).toBe("Sin pagos en los próximos 7 días");
        expect(DASHBOARD_TEXTS.owesTruncated).toBe("Se muestran los 20 hogares más antiguos.");
        expect(DASHBOARD_TEXTS.owesEmpty).toBe("No debes nada a otras personas");
        expect(DASHBOARD_TEXTS.owedEmpty).toBe("Nadie te debe por ahora");
        expect(DASHBOARD_TEXTS.nothingDueTitle).toBe("No tienes pagos pendientes este mes");
        expect(DASHBOARD_TEXTS.welcomeTitle).toBe("Empieza creando una cuenta");
        expect(DASHBOARD_TEXTS.exMember).toBe("Ex integrante del hogar");
        expect(DASHBOARD_TEXTS.installmentNumber(3, 12)).toBe("Mensualidad 3 de 12");
        expect(DASHBOARD_TEXTS.debtGroup("Casa Roma")).toBe("Pagos pendientes en Casa Roma");
        expect(DASHBOARD_TEXTS.noDeadline).toBe("Sin fecha límite");
        expect(DASHBOARD_TEXTS.conceptLabels).toEqual({
            LOAN: "Préstamo",
            HOUSEHOLD_EXPENSE: "Gasto del hogar",
            SETTLEMENT: "Liquidación",
            PERSONAL_DEBT: "Deuda personal",
        });
    });

    it("la tarjeta de ejemplo usa el id esperado", () => {
        expect(card().accountId).toBe(VISA);
    });
});

describe("monthLabel y formatClock siguen el locale vigente", () => {
    it("en-US escribe el mes y la hora a su manera", () => {
        setFormat({ locale: "en-US", currency: "USD" });
        expect(monthLabel("2026-12")).toBe("December 2026");
        expect(formatClock("2026-12-15T18:05:00.000Z", "America/Mexico_City")).toMatch(/^12:05/);
    });
});
