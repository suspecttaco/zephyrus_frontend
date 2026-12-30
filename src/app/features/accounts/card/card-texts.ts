const plural = (count: number, one: string, many: string) => (count === 1 ? one : many);

const untilText = (days: number) => (days === 0 ? "hoy" : days === 1 ? "en 1 día" : `en ${String(days)} días`);

export const CARD_TEXTS = {
    tabsLabel: "Vistas de la tarjeta",
    tabCycle: "Ciclo y movimientos",
    tabInstallments: (count: number) => `Compras a plazos (${String(count)})`,
    tabPayments: "Historial de pagos",

    cutOffToday: "Hoy",
    cutOffTomorrow: "Mañana",
    cutOffInDays: (days: number) => `Faltan ${String(days)} días`,
    cutOffCompact: (days: number, day: string) =>
        days === 0
            ? `Corte hoy · ${day}`
            : days === 1
              ? `Corte mañana · ${day}`
              : `Corte en ${String(days)} días · ${day}`,
    paymentLimit: (date: string, days: number) => `Pago límite: ${date} (${untilText(days)})`,
    payShort: "Pagar",
    details: "Detalles",
    detailsRegion: "Detalles de la tarjeta",

    noCreditForExpenses: "Sin crédito para gastos nuevos hasta que los cargos consuman lo reservado.",
    includesInstallments: (amount: string) => `Incluye ${amount} de compras a meses por cargar.`,
    totalWithInstallments: (total: string, installments: string) => `Total: ${total} (${installments} a meses)`,
    owedToMeCard: "Te deben de esta tarjeta",
    owedToMeShort: "Te deben",
    ownShareCycle: "Tu parte de este ciclo",
    installmentsNextCutOff: "Mensualidades próximo corte",
    nextCutOffShort: "Próx. corte",
    usageValue: (percent: number) => `${String(percent)} %`,

    statementRegion: "Estado de cuenta cerrado",
    statementClosed: (date: string) => `Estado cerrado el ${date}`,
    statementDue: (date: string) => `Vence el ${date}`,
    statementBalance: "Saldo del estado",
    statementPaid: "Pagado",
    statementPayable: "Por pagar",
    statementUnbilled: "No facturado",

    cycleRangeCompact: (start: string, end: string) => `${start} – ${end}`,
    cycleLine: (cutOff: string, limit: string | null) =>
        limit === null ? `Corte: ${cutOff} · Sin fecha límite de pago` : `Corte: ${cutOff} · Pago límite: ${limit}`,
    cycleLineCompact: (cutOff: string, limit: string | null) =>
        limit === null ? `Corte: ${cutOff} · Sin fecha límite` : `Corte: ${cutOff} · Límite: ${limit}`,
    totalProjected: "Por cargar en el ciclo",
    projectedCompact: (amount: string) => `Por cargar: ${amount}`,
    creditsNote: (count: number) =>
        `${String(count)} ${plural(count, "movimiento", "movimientos")} · Se informan aparte`,
    previousCompact: "Anterior",
    nextCompact: "Siguiente",
    filteringPage: (count: number) => `Filtrando los ${String(count)} de esta página`,

    installmentsTitle: (name: string) => `Compras a plazos de ${name}`,
    installmentsSummary: (plans: string, reserve: string, next: string) =>
        `${plans} · Reserva total de ${reserve} · Próximo cargo ${next}`,
    viewAllCards: "Ver todas las tarjetas",
    filterPurchases: (name: string) => `Filtrar compras a plazos de ${name}`,
    monthsInterestFree: (count: number, total: string) =>
        `${String(count)} ${plural(count, "mes", "meses")} sin intereses · ${total} total`,
    progressOf: (done: number, total: number) => `${String(done)} / ${String(total)}`,
    remaining: (amount: string) => `Restan ${amount}`,
    perMonth: (amount: string) => `${amount} / mes`,
    viewPurchaseDetail: "Ver detalle de compra",

    paymentTransferFrom: (origin: string, date: string) => `Transferencia desde ${origin} · ${date}`,
    paymentFromCompact: (origin: string, date: string) => `Desde ${origin} · ${date}`,
    paymentsCount: (count: number) => `${String(count)} ${plural(count, "abono registrado", "abonos registrados")}`,
    paymentTitleFallback: (origin: string) => `Pago desde ${origin}`,
} as const;
