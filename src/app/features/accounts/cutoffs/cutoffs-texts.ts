import type { ValidationMessageSet } from "@app/core/api";
import { amountExample, moneyPlaceholder } from "@app/shared/format/money-hints";
import { PAYMENT_DISCARD_TEXTS } from "./payment-discard-texts";

const plural = (count: number, one: string, many: string) => (count === 1 ? one : many);

const ORIGIN_REQUIRED = "Elige la cuenta de origen.";
const amountInvalid = () => `Escribe un monto mayor que cero, por ejemplo ${amountExample(125050)}.`;
const AMOUNT_TOO_LARGE = "El monto es demasiado grande.";
const DESCRIPTION_MAX = "La descripción admite hasta 1000 caracteres.";
const DATE_INVALID = "Escribe una fecha válida.";

export const CUTOFF_TEXTS = {
    routeTitles: {
        list: "Cortes y pagos de tarjeta · Zephyrus",
    },
    ...PAYMENT_DISCARD_TEXTS,

    title: "Cortes y pagos de tarjeta",
    subtitle: "Próximos cortes, fecha límite de pago y pagos de tus tarjetas.",
    timelineTitle: "Próximos cortes por tarjeta",
    timelineRegion: "Línea de tiempo de cortes",
    noCutTitle: "Tarjetas sin día de corte",
    noCutHint: "Agrega el día de corte para ver sus ciclos.",
    noCutNone: "Ninguna de tus tarjetas tiene día de corte",
    noCutsFailedTitle: "No pudimos cargar las tarjetas sin corte",
    configureCutOff: "Configurar corte",
    emptyTitle: "Primero crea una tarjeta de crédito",
    emptyMessage: "Los cortes y los pagos se llevan por tarjeta de crédito.",
    emptyReaderMessage: "Cuando haya tarjetas de crédito, aparecerán aquí.",
    createCard: "Crear tarjeta de crédito",

    cutOffToday: "Hoy",
    cutOffTomorrow: "Mañana",
    cutOffInDays: (days: number) => `Faltan ${String(days)} días`,
    cutOffLine: (date: string) => `Corte: ${date}`,
    noDeadline: "Sin fecha límite de pago",
    configurePaymentDays: "Configurar fecha límite",
    chargedDebt: "Deuda cargada",
    balanceInFavor: "Saldo a favor",
    installmentsAtCutOff: (amount: string) => `Mensualidades en el corte: ${amount}`,
    usageLabel: (percent: number) => `Uso del límite (${String(percent)} %)`,
    viewCycle: "Ver ciclo",
    pay: "Pagar",
    payCard: "Pagar tarjeta",
    noDebtLegend: "Sin deuda cargada",

    viewInstallments: "Ver compras a plazos",
    notCreditTitle: "Solo las tarjetas de crédito tienen cortes y pagos",
    notCreditMessage: "Elige una tarjeta de crédito desde la lista de cortes.",
    noCutOffTitle: "Esta tarjeta no tiene día de corte",
    noCutOffMessage: "Agrega el día de corte para ver los ciclos de la tarjeta.",
    cycleRange: (start: string, end: string) => `${start} – ${end}`,
    cycleAnnounce: (range: string) => `Ciclo del ${range}`,
    statusClosed: "Cerrado",
    statusCurrent: "En curso",
    statusFuture: "Proyectado",
    previousCycle: "Ciclo anterior",
    nextCycle: "Ciclo siguiente",
    previousCycleOf: (date: string) => `Ciclo anterior, corte ${date}`,
    nextCycleOf: (date: string) => `Ciclo siguiente, corte ${date}`,
    currentCycle: "Ir al ciclo actual",
    cycleNavLabel: "Navegación entre ciclos",

    totalsRegion: "Totales del ciclo",
    totalCharges: "Cargos del ciclo",
    totalProjected: "Mensualidades y pagos por cargar",
    totalCycle: "Total del ciclo",
    totalCycleNote: "Cargos más lo que falta por cargar",
    totalCredits: "Abonos y reembolsos",
    owedInRow: (amount: string) => `Te deben ${amount}`,
    movementsCount: (count: number) => `${String(count)} ${plural(count, "movimiento", "movimientos")}`,
    elementsCount: (count: number) => `${String(count)} ${plural(count, "elemento", "elementos")}`,

    projectedTitle: "Por cargar en este ciclo",
    projectedNote: "Las mensualidades se cargan el día del corte y cuentan en el ciclo que cierra.",
    projectedRegion: "Mensualidades y pagos por cargar",
    installmentOf: (number: number, total: number) => `Mensualidad ${String(number)} de ${String(total)}`,
    recurring: "Pago recurrente",
    occurrenceOverdue: "Vencido",
    occurrenceUpcoming: "Por confirmar",
    viewPurchase: "Ver compra",
    viewRecurring: "Ver pago",

    movementsTitle: "Movimientos del ciclo",
    movementsRegion: "Lista de movimientos del ciclo",
    postingInProcess: "En proceso",
    postedOn: (date: string) => `Asentado el ${date}`,
    shiftedTo: (date: string) => `Cuenta al ciclo del ${date}`,

    cycleEmptyTitle: "Este ciclo no tiene movimientos",
    cycleEmptyMessage: "Cuando haya cargos, abonos o mensualidades por cargar, aparecerán aquí.",
    cycleUnavailableTitle: "Ese ciclo no está disponible",
    cycleUnavailableMessage:
        "Solo se consultan los últimos 24 ciclos y los próximos 12, y solo en fechas de corte de la tarjeta.",
    cycleTooLarge: "Este ciclo tiene demasiados movimientos para mostrarse (más de 5,000).",
    cycleErrorTitle: "No pudimos cargar el ciclo",
    historyTitle: "Historial de pagos",
    historyRegion: "Lista de pagos de la tarjeta",
    paymentsCount: (count: number) => `${String(count)} ${plural(count, "pago", "pagos")}`,
    paymentOf: (amount: string) => `Pago de ${amount}`,
    otherAccount: "Otra cuenta",
    historyEmptyTitle: "Todavía no hay pagos en esta tarjeta",
    historyEmptyMessage: "Los pagos que registres aparecerán aquí.",
    historyEmptyReaderMessage: "Cuando haya pagos, aparecerán aquí.",
    viewHistory: "Ver historial",

    payTitle: "Pagar tarjeta",
    payDebt: (amount: string) => `Deuda cargada: ${amount}`,
    payStatement: (amount: string, due: string | null) =>
        due === null ? `Por pagar: ${amount}` : `Por pagar: ${amount} · Vence el ${due}`,
    originInsufficient: "Saldo insuficiente",
    originKind: (type: string) => `${type} · Saldo`,
    descriptionPlaceholder: (card: string) => `Pago a ${card}`,
    origin: "Cuenta de origen",
    amount: "Monto",
    get amountPlaceholder() {
        return moneyPlaceholder();
    },
    amountMax: (max: string) => `Máximo: ${max}`,
    payAll: "Pagar toda la deuda cargada",
    date: "Fecha",
    description: "Descripción",
    descriptionHint: "Opcional. Si la dejas vacía, la tarjeta registra su descripción habitual.",
    reserveNotice: (amount: string) =>
        `La reserva de ${amount} de tus compras a meses no se paga aquí: cada mensualidad se cobra completa en su corte.`,
    noDebtTitle: "Esta tarjeta no tiene deuda cargada",
    noDebtMessage:
        "Los pagos se aplican al saldo ya cargado; las mensualidades de tus compras a meses se cobran solas en su corte.",
    viewCycleLink: "Ver ciclo",
    noOriginTitle: "Necesitas una cuenta de débito o efectivo para pagar",
    noOriginMessage: "El pago sale de una cuenta de débito o de efectivo.",
    createAccount: "Crear cuenta",
    submit: "Confirmar pago",
    submitting: "Registrando…",
    cancel: "Cancelar",
    formError: "No pudimos cargar el formulario de pago",

    originRequired: ORIGIN_REQUIRED,
    get amountInvalid() {
        return amountInvalid();
    },
    amountOverDebt: (debt: string) => `El monto es mayor que la deuda cargada (${debt}).`,
    dateInvalid: DATE_INVALID,
    descriptionTooLong: DESCRIPTION_MAX,
    reviewData: "Revisa los datos e inténtalo de nuevo.",

    conflictNotice:
        "No se pudo registrar el pago: la tarjeta ya no tiene deuda cargada o el monto supera lo que debe. Revisa la deuda e inténtalo de nuevo.",
    conflictField: "El monto supera la deuda cargada.",
    gone: "La tarjeta o la cuenta de origen ya no existe.",
    unknown: "No pudimos confirmar si el pago se registró. Revisa el historial de pagos antes de volver a intentarlo.",
    paid: (amount: string, card: string, debt: string) =>
        `Pago de ${amount} registrado. Deuda cargada de «${card}»: ${debt}.`,
    cardFallback: "tu tarjeta",
} as const;

export const CUTOFF_MESSAGES: ValidationMessageSet = {
    fields: {
        sourceAccountId: {
            required: ORIGIN_REQUIRED,
            invalid_type: ORIGIN_REQUIRED,
            invalid_format: ORIGIN_REQUIRED,
        },
        amountInCents: {
            required: amountInvalid,
            invalid_type: amountInvalid,
            min_value: amountInvalid,
            max_value: AMOUNT_TOO_LARGE,
        },
        description: {
            required: DESCRIPTION_MAX,
            invalid_type: DESCRIPTION_MAX,
            min_length: "La descripción no puede estar vacía.",
            max_length: DESCRIPTION_MAX,
        },
        date: {
            required: DATE_INVALID,
            invalid_type: DATE_INVALID,
            invalid_format: DATE_INVALID,
        },
    },
    fieldFallbacks: {
        sourceAccountId: ORIGIN_REQUIRED,
        get amountInCents() {
            return amountInvalid();
        },
        description: DESCRIPTION_MAX,
        date: DATE_INVALID,
    },
};
