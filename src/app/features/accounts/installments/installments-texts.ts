import { ApiError, type ValidationMessageSet } from "@app/core/api";
import { amountExample } from "@app/shared/format/money-hints";
import { INSTALLMENT_DISCARD_TEXTS } from "./installment-discard-texts";
import type { CycleConflict } from "./installment-model";

// Mensajes fijos de details[0] del 409 de «pagar» (CONFLICT_MESSAGES del backend); api:messages vigila que coincidan.
export const CYCLE_CONFLICT_MESSAGES: Readonly<Record<string, CycleConflict>> = {
    "the installment of the current cycle is already charged": "CYCLE_CHARGED",
    "an installment of this purchase was already charged for the cycle that closes today": "CHARGED_FOR_CLOSING_CYCLE",
};

export function conflictReasonOf(error: unknown): CycleConflict | null {
    if (!(error instanceof ApiError) || error.status !== 409) {
        return null;
    }
    const detail = error.details.at(0);
    if (detail?.field !== "installmentPurchase") {
        return null;
    }
    return CYCLE_CONFLICT_MESSAGES[detail.message] ?? null;
}

const conflictNotice = (reason: CycleConflict) =>
    reason === "CHARGED_FOR_CLOSING_CYCLE"
        ? "Hoy es día de corte y ya se cargó una mensualidad del ciclo que cierra hoy."
        : "La mensualidad de este ciclo ya está cargada.";

const plural = (count: number, one: string, many: string) => (count === 1 ? one : many);

const CARD_REQUIRED = "Elige la tarjeta de crédito.";
const DESCRIPTION_REQUIRED = "Escribe qué compraste.";
const DESCRIPTION_MAX = "La descripción admite hasta 1000 caracteres.";
const amountInvalid = () => `Escribe un monto mayor que cero, por ejemplo ${amountExample(125050)}.`;
const AMOUNT_TOO_LARGE = "El monto es demasiado grande.";
const INSTALLMENTS_INVALID = "Escribe un número entero de mensualidades entre 1 y 120.";
const COUNT_INVALID = "Elige un número entero de mensualidades, de 1 en adelante.";
const MONTHLY_MISMATCH = "La mensualidad no coincide con el monto entre las mensualidades. Vuelve a intentarlo.";

export const INSTALLMENT_TEXTS = {
    routeTitles: {
        list: "Tarjetas y compras a plazos · Zephyrus",
        detail: "Compra a plazos · Zephyrus",
    },
    ...INSTALLMENT_DISCARD_TEXTS,

    title: "Tarjetas y compras a plazos",
    routeTitle: "Nueva compra a plazos",
    subtitleOne: (name: string) => `Compras a meses sin intereses de «${name}».`,
    subtitleMany: "Elige una tarjeta para ver sus compras a meses.",
    newPurchase: "Nueva compra a plazos",
    cardLabel: "Tarjeta",
    noCardsTitle: "Primero crea una tarjeta de crédito",
    noCardsMessage: "Las compras a meses se registran sobre una tarjeta de crédito.",
    noCardsReaderMessage: "Cuando haya tarjetas de crédito, aparecerán aquí.",
    createCard: "Crear tarjeta de crédito",
    backToAccounts: "Volver a cuentas",

    summaryRegion: "Resumen de la tarjeta",
    summaryErrorTitle: "No pudimos cargar el resumen de la tarjeta",
    debtTitle: "Deuda total",
    debtNote: (charged: string, installments: string) => `Cargada ${charged} + a meses ${installments}`,
    availableTitle: "Crédito disponible",
    limitNote: (limit: string) => `Límite de ${limit}`,
    cutOffTitle: "Próximo corte",
    cutoffsLink: "Cortes y pagos",
    noCutOff: "Sin día de corte",
    cutOffToday: "Hoy",
    cutOffInDays: (days: number) => (days === 1 ? "Falta 1 día" : `Faltan ${String(days)} días`),
    nextTitle: "Mensualidades del próximo corte",
    activePlans: (count: number) =>
        count === 0 ? "Sin planes activos" : `${String(count)} ${plural(count, "plan activo", "planes activos")}`,

    sectionTitle: "Compras a plazos (Meses sin intereses)",
    purchaseCount: (total: number) => `${String(total)} ${plural(total, "compra", "compras")}`,
    statusLabel: "Estado",
    statusActive: "Activas",
    statusFinished: "Terminadas",
    statusAll: "Todas",
    listRegion: "Lista de compras a plazos",
    paginationLabel: "Paginación de compras a plazos",
    emptyActiveTitle: "No tienes compras a plazos activas en esta tarjeta",
    emptyActiveMessage: "Registra una compra a meses para ver aquí su avance.",
    emptyFinishedTitle: "Aún no hay compras terminadas en esta tarjeta",
    emptyFinishedMessage: "Las compras liquidadas o canceladas aparecen aquí.",
    emptyAllTitle: "Esta tarjeta aún no tiene compras a plazos",
    emptyAllMessage: "Registra una compra a meses para empezar.",
    emptyReaderMessage: "Cuando haya compras a plazos, aparecerán aquí.",

    allRegion: "Resumen de compras a plazos",
    allTotalDebt: "Deuda a plazos total",
    allActiveCards: (count: number) => (count === 1 ? "En 1 tarjeta activa" : `En ${String(count)} tarjetas activas`),
    allMonthTitle: "Mensualidades del mes",
    allMonthPlans: (count: number) => (count === 1 ? "1 plan este mes" : `${String(count)} planes este mes`),
    allNextTitle: "Próximo cargo",
    allNoNextCharge: "Sin próximo cargo",
    allNextLine: (amount: string, following: { date: string; amount: string } | null) =>
        following === null ? amount : `${amount} · después ${following.date} (${following.amount})`,
    allProgressTitle: "Avance acumulado",
    allProgressValue: (done: number, total: number) => `${String(done)} de ${String(total)}`,
    allProgressNote: "Mensualidades cubiertas",
    allSummaryErrorTitle: "No pudimos cargar el resumen de compras a plazos",
    allListTitle: "Todas las compras a plazos (Meses sin intereses)",
    allCount: (purchases: number, cards: number) =>
        `${String(purchases)} ${plural(purchases, "compra", "compras")} en ${String(cards)} ${plural(cards, "tarjeta", "tarjetas")}`,
    allFilterLabel: "Filtrar compras a plazos",
    allEmptyActiveTitle: "No tienes compras a plazos activas",
    allEmptyFinishedTitle: "Aún no hay compras terminadas",
    allEmptyAllTitle: "Aún no tienes compras a plazos",
    allNoCardsTitle: "Primero crea una tarjeta de crédito",

    monthsOf: (count: number, monthly: string) =>
        `${String(count)} ${plural(count, "mensualidad", "mensualidades")} de ${monthly}`,
    covered: (done: number, total: number) => `Cubiertas ${String(done)} de ${String(total)}`,
    remainingDebt: "Deuda restante",
    ofTotal: (total: string) => `de ${total}`,
    progressLabel: (description: string) => `Progreso de ${description}`,
    progressText: (done: number, total: number) => `${String(done)} de ${String(total)} mensualidades`,
    chargedAdvanced: (charged: number, advanced: number) =>
        `Cargadas ${String(charged)} · Adelantadas ${String(advanced)}`,
    partialNote: (amount: string) => `Abono de ${amount} en la última mensualidad`,
    nextCharge: (date: string, amount: string) => `Próximo cargo: ${date} · ${amount}`,
    viewDetail: "Ver detalle",

    pay: "Pagar mensualidad",
    advance: "Adelantar",
    cancelPlan: "Cancelar plan",
    cycleConflictNotice: conflictNotice,
    cycleConflictLegend: (reason: CycleConflict, date: string) => `${conflictNotice(reason)} Próximo cargo: ${date}.`,
    payTitle: (number: number, total: number) => `Pagar la mensualidad ${String(number)} de ${String(total)}`,
    payMessage: (amount: string, card: string, description: string) =>
        `Se cargará ${amount} a «${card}» como un egreso por la mensualidad de este ciclo de «${description}». Esta acción no se puede deshacer.`,
    paid: (number: number, total: number, amount: string) =>
        `Mensualidad ${String(number)} de ${String(total)} pagada: ${amount}.`,
    cancelTitle: (description: string) => `¿Cancelar «${description}»?`,
    cancelMessage: (card: string, description: string) =>
        `Se libera el crédito reservado y se abona a «${card}» lo ya cargado o adelantado con un movimiento «Reembolso: ${description}». Los cargos hechos no se borran. Esta acción no se puede deshacer.`,
    cancelKeep: "Conservar plan",
    cancelled: "Plan cancelado. El reembolso aparece en los movimientos de la tarjeta.",
    notActive: "Esta compra ya no está activa.",
    cycleAlreadyCharged: "La mensualidad de este ciclo ya está cargada.",
    alreadyClosed: "Esta compra ya estaba liquidada o cancelada.",
    purchaseGone: "Esta compra ya no existe.",

    advanceTitle: "Adelantar mensualidades",
    modeLabel: "Modo de adelanto",
    byCount: "Por mensualidades",
    byAmount: "Por monto",
    countLabel: "Mensualidades a adelantar",
    decrement: "Restar una mensualidad",
    increment: "Sumar una mensualidad",
    maxCount: (remaining: number, total: number) => `Máximo disponible: ${String(remaining)} de ${String(total)}`,
    countPreview: (cost: string, card: string, count: number) =>
        `Se cargarán ${cost} a «${card}» y se quitan ${count === 1 ? "la última mensualidad" : `las últimas ${String(count)} mensualidades`} del plan.`,
    settlesPurchase: "Esto liquida la compra.",
    amountLabel: "Monto a adelantar",
    maxAmount: (amount: string) => `Máximo adelantable: ${amount}`,
    amountPreview: (installments: number, partial: string | null) =>
        `Cubre ${String(installments)} ${plural(installments, "mensualidad completa", "mensualidades completas")}${partial === null ? "." : ` y deja un abono de ${partial} en la última.`}`,
    onlyOneLeft: "Solo queda una mensualidad: usa «Pagar mensualidad» o adelanta por mensualidades.",
    get amountRequired() {
        return amountInvalid();
    },
    amountOverMax: (max: string) => `El monto máximo que se puede adelantar es ${max}.`,
    advanceSubmit: "Adelantar",
    advancing: "Adelantando…",
    closePanel: "Cancelar",
    advancedCount: (count: number, amount: string) =>
        `Se ${plural(count, "adelantó 1 mensualidad", `adelantaron ${String(count)} mensualidades`)}: ${amount}.`,
    advancedAmount: (amount: string) => `Se adelantó ${amount}.`,
    advanceConflict: (left: number) =>
        `Ya no puedes adelantar tanto: ${plural(left, "queda 1 mensualidad", `quedan ${String(left)} mensualidades`)} por cargar.`,
    reviewData: "Revisa los datos e inténtalo de nuevo.",

    backToList: "Volver a tarjetas y plazos",
    backToPurchases: "Volver a compras a plazos",
    cardFallback: "tu tarjeta",
    metricsRegion: "Datos de la compra",
    monthly: "Mensualidad",
    purchaseTotal: "Total de la compra",
    installmentsMetric: "Mensualidades",
    nextChargeTitle: "Próximo cargo",
    settledNote: "Liquidada: no quedan mensualidades por cargar",
    cancelledNote: "Cancelada: se liberó el crédito reservado y se abonó lo ya cargado",
    viewMovements: "Ver movimientos de la tarjeta",
    registerDebt: "Registrar deuda de esta compra",
    viewPurchases: "Ver compras a plazos",
    summaryFailed: "No pudimos cargar el corte de la tarjeta; el calendario muestra solo el próximo cargo.",

    calendarTitle: "Calendario de mensualidades",
    calendarHintCutOff: "Fechas previstas según el corte de la tarjeta",
    calendarHintDay: "Fechas previstas según el día de la compra",
    rowTitle: (number: number, total: number) => `Mensualidad ${String(number)} de ${String(total)}`,
    stateCharged: "Cargada",
    stateNext: "Próxima",
    statePending: "Por cargar",
    stateAdvanced: "Adelantada",
    stateCancelled: "Cancelada",
    noDate: "Sin fecha programada",
    withPartial: (amount: string) => `con abono de ${amount}`,
    showAll: (total: number) => `Ver las ${String(total)} mensualidades`,
    showLess: "Ver menos",

    formSubtitle: "Reserva tu crédito y se cobra mes a mes en cada corte.",
    description: "Descripción",
    descriptionHint: "Por ejemplo, Refrigerador.",
    descriptionPlaceholder: "Ej. Refrigerador",
    totalPlaceholder: "0.00",
    decreaseInstallments: "Disminuir mensualidades",
    increaseInstallments: "Aumentar mensualidades",
    installmentsInput: "Número de mensualidades",
    cardKind: "Crédito · Disponible",
    total: "Monto total",
    installments: "Mensualidades",
    shortcuts: "Plazos comunes",
    shortcut: (count: number) => `${String(count)} meses`,
    summaryTitle: "Resumen de la compra",
    typeAmount: "Escribe el monto para ver la mensualidad.",
    summaryMonthly: (count: number, monthly: string) =>
        `${String(count)} ${plural(count, "mensualidad", "mensualidades")} de ${monthly}`,
    reserve: (debt: string) => `Deuda a reservar: ${debt}`,
    roundingNote: (extra: string) => `Incluye ${extra} por el redondeo hacia arriba`,
    creditLine: (card: string, available: string, after: string) =>
        `Crédito disponible de «${card}»: ${available} → después de reservar: ${after}`,
    exceeds: "Esta compra excede tu crédito disponible actual.",
    cancel: "Cancelar",
    submit: "Registrar compra a plazos",
    submitting: "Registrando…",
    registered: "Compra a plazos registrada.",

    cardRequired: CARD_REQUIRED,
    descriptionRequired: DESCRIPTION_REQUIRED,
    descriptionTooLong: DESCRIPTION_MAX,
    get amountInvalid() {
        return amountInvalid();
    },
    amountTooLarge: "El monto es demasiado grande para ese número de mensualidades.",
    installmentsInvalid: INSTALLMENTS_INVALID,
    creditLimit: (card: string, debt: string, available: string | null) =>
        available === null
            ? `No hay crédito suficiente en «${card}» para reservar ${debt}.`
            : `No hay crédito suficiente en «${card}» para reservar ${debt}. Disponible: ${available}.`,
    creditLimitField: "La deuda de la compra es mayor que el crédito disponible.",
    invalidCard: "Elige una tarjeta de crédito válida.",
} as const;

export const INSTALLMENT_MESSAGES: ValidationMessageSet = {
    fields: {
        accountId: {
            required: CARD_REQUIRED,
            invalid_type: CARD_REQUIRED,
            invalid_format: CARD_REQUIRED,
        },
        description: {
            required: DESCRIPTION_REQUIRED,
            invalid_type: DESCRIPTION_REQUIRED,
            min_length: DESCRIPTION_REQUIRED,
            max_length: DESCRIPTION_MAX,
        },
        totalAmountInCents: {
            required: amountInvalid,
            invalid_type: amountInvalid,
            min_value: amountInvalid,
            max_value: AMOUNT_TOO_LARGE,
        },
        totalInstallments: {
            required: INSTALLMENTS_INVALID,
            invalid_type: INSTALLMENTS_INVALID,
            min_value: INSTALLMENTS_INVALID,
            max_value: INSTALLMENTS_INVALID,
        },
        monthlyPaymentInCents: {
            required: MONTHLY_MISMATCH,
            invalid_type: MONTHLY_MISMATCH,
            min_value: MONTHLY_MISMATCH,
            max_value: MONTHLY_MISMATCH,
            monthly_payment_mismatch: MONTHLY_MISMATCH,
        },
        count: {
            required: COUNT_INVALID,
            invalid_type: COUNT_INVALID,
            min_value: COUNT_INVALID,
            max_value: "Puedes adelantar hasta 120 mensualidades.",
        },
        amountInCents: {
            required: amountInvalid,
            invalid_type: amountInvalid,
            min_value: amountInvalid,
            max_value: AMOUNT_TOO_LARGE,
        },
    },
    fieldFallbacks: {
        accountId: CARD_REQUIRED,
        description: DESCRIPTION_REQUIRED,
        get totalAmountInCents() {
            return amountInvalid();
        },
        totalInstallments: INSTALLMENTS_INVALID,
        monthlyPaymentInCents: MONTHLY_MISMATCH,
        count: COUNT_INVALID,
        get amountInCents() {
            return amountInvalid();
        },
    },
};
