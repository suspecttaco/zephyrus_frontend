import type { ValidationMessageSet } from "@app/core/api";

const NAME_REQUIRED = "Escribe el nombre de la cuenta.";
const LIMIT_INVALID = "Escribe un límite de crédito mayor que cero.";
const CUT_OFF_INVALID = "El día de corte debe ser un número entero del 1 al 31.";
const PAYMENT_DAYS_INVALID = "Los días para pagar deben ser un número entero del 1 al 28.";
const CYCLE_INVALID = "Elige una de las dos opciones.";

export const ACCOUNT_TEXTS = {
    routeTitles: {
        list: "Cuentas · Zephyrus",
        detail: "Detalle de cuenta · Zephyrus",
    },
    listTitle: "Mis cuentas privadas",
    listKicker: (count: number) =>
        count === 1
            ? "1 cuenta privada · Solo visible para ti"
            : `${String(count)} cuentas privadas · Solo visibles para ti`,
    figuresRegion: "Resumen de tus cuentas",
    liquidity: "Liquidez disponible (débito + efectivo)",
    chargedDebtTotal: "Deuda cargada en tarjetas",
    chargedDebtTotalShort: "Deuda en tarjetas",
    availableCreditTotal: "Crédito disponible total",
    availableCreditTotalShort: "Crédito disponible",
    sectionTitles: { CREDIT: "Tarjetas de crédito", DEBIT: "Cuentas de débito", CASH: "Efectivo en mano" },
    creditTitleShort: "Tarjetas",
    creditLimitShort: (amount: string) => `Límite ${amount}`,
    creditLimitTotal: (amount: string) => `Límite total ${amount}`,
    addCashPrompt: "¿Quieres registrar otra cartera o caja chica?",
    addCashPromptShort: "¿Otra cartera o caja chica?",
    addCash: "+ Agregar efectivo",
    detail: "Detalle",
    detailOf: (name: string) => `Ver detalle de ${name}`,
    cutoffsShort: "Cortes",
    cutoffsOf: (name: string) => `Ver cortes de ${name}`,
    listSubtitle: "Tus cuentas personales nunca aparecen en las vistas compartidas del grupo.",
    listRegion: "Lista de cuentas",
    typeCount: (count: number) => (count === 1 ? "1 cuenta" : `${String(count)} cuentas`),
    paymentDueBadge: (days: number) =>
        days === 0 ? "Vence hoy" : days === 1 ? "Vence en 1 día" : `Vence en ${String(days)} días`,
    overdueBadge: (days: number) => (days === 1 ? "Venció hace 1 día" : `Venció hace ${String(days)} días`),
    cutOffBadge: (days: number) =>
        days === 0 ? "Corte hoy" : days === 1 ? "Corte en 1 día" : `Corte en ${String(days)} días`,
    dueUnavailable: "No pudimos cargar los vencimientos; las tarjetas se ordenan por deuda.",
    newAccount: "Nueva cuenta",
    emptyTitle: "Todavía no tienes cuentas",
    emptyMessage: "Crea tu primera cuenta para empezar a registrar tu dinero.",
    emptyReaderMessage: "Cuando haya cuentas, aparecerán aquí.",
    availableBalance: "Saldo disponible",
    chargedDebt: "Deuda cargada",
    balanceInFavor: "Saldo a favor",
    usageLabel: "Uso del límite",
    usage: (percent: number) => `Uso del límite (${String(percent)} %)`,
    cutOffAndAvailableShort: (cutOffDay: number | null, available: string) =>
        cutOffDay === null ? `Disp. ${available}` : `Corte día ${String(cutOffDay)} · Disp. ${available}`,
    cutOffAndAvailable: (cutOffDay: number | null, available: string) =>
        cutOffDay === null ? `Disponible ${available}` : `Corte día ${String(cutOffDay)} · Disponible ${available}`,
    viewDetail: "Ver detalle",
    cutoffsLink: "Cortes y pagos",
    viewCycle: "Ver ciclo",
    payCard: "Pagar tarjeta",
    editAccount: (name: string) => `Editar ${name}`,
    deleteAccount: (name: string) => `Eliminar ${name}`,
    edit: "Editar",
    remove: "Eliminar",

    formCreateTitle: "Agregar nueva cuenta",
    formEditTitle: "Editar cuenta",
    formEditSubtitle: "Ajusta el nombre, límite de crédito y las reglas de corte de tu tarjeta.",
    formSubtitle: "Toda cuenta nueva empieza con saldo cero; el saldo cambia con tus movimientos.",
    name: "Nombre de la cuenta",
    namePlaceholder: "Ej. Nómina principal, Visa Oro, Cartera",
    type: "Tipo de cuenta",
    typeLocked: "El tipo no se puede cambiar.",
    limit: "Límite de crédito",
    limitHint: "Monto en tu moneda.",
    cutOffDay: "Día de corte",
    cutOffDayHint: "Del 1 al 31.",
    paymentDueDays: "Días para pagar después del corte",
    paymentDueDaysHint: "Opcional, del 1 al 28.",
    purchaseCycle: "Compra hecha el día del corte",
    cycleNext: "Entra al siguiente ciclo",
    cycleClosing: "Entra al ciclo que cierra",
    create: "Crear cuenta",
    creating: "Creando…",
    save: "Guardar cambios",
    saving: "Guardando…",
    cancel: "Cancelar",
    created: "Cuenta creada.",
    updated: "Cuenta actualizada.",
    nameRequired: NAME_REQUIRED,
    limitRequired: LIMIT_INVALID,
    cutOffRequired: CUT_OFF_INVALID,
    paymentDaysInvalid: PAYMENT_DAYS_INVALID,
    limitBelowDebt: "El límite no puede ser menor que la deuda usada más las compras a meses reservadas.",
    discardTitle: "¿Descartar los cambios?",
    discardMessage: "Los cambios que hiciste en la cuenta no se han guardado.",
    discardConfirm: "Descartar",
    discardCancel: "Seguir editando",

    deleteTitle: (name: string) => `¿Eliminar "${name}"?`,
    deleteMessage:
        "Solo se pueden eliminar cuentas sin movimientos, sin compras a meses ni pagos recurrentes y con saldo en cero. Esta acción no se puede deshacer.",
    deleteConfirm: "Eliminar cuenta",
    deleted: "Cuenta eliminada.",
    deleteBlocked: (name: string) =>
        `No se puede eliminar «${name}»: tiene movimientos, compras a meses, pagos recurrentes o saldo distinto de cero.`,
    deleteGone: "La cuenta ya no existe.",

    backToList: "Volver a cuentas",
    notFoundTitle: "No encontramos lo que buscas",
    metricsRegion: "Resumen de la cuenta",
    balance: "Saldo",
    availableCredit: "Crédito disponible",
    totalLimit: (amount: string) => `Límite total de ${amount}`,
    totalDebt: "Deuda total",
    owedToMe: "Te deben de esto",
    owedToMeAccount: "Te deben de esta cuenta",
    owedToMeAccountNote: "Préstamos y deudas activas ligadas a esta cuenta.",
    ownShare: "Tu parte",
    ownShareNote: "Deuda total menos lo que te deben",
    nobodyOwes: "Nadie te debe de esta tarjeta",
    viewAccountDebts: "Ver las deudas de esta cuenta",
    includesInstallments: (amount: string) => `Incluye ${amount} de compras a meses por cargar`,
    nextCutOff: (date: string) => `Próximo corte: ${date}`,
    cutOffToday: "Hoy",
    cutOffInDays: (days: number) => (days === 1 ? "En 1 día" : `En ${String(days)} días`),
    paymentDeadline: (date: string) => `Fecha límite de pago: ${date}`,
    pendingPayment: (date: string, days: number) =>
        `Pago pendiente de tu último corte: vence ${date} (${days === 0 ? "hoy" : days === 1 ? "en 1 día" : `en ${String(days)} días`})`,

    installmentsTitle: "Próximas parcialidades",
    installmentsEmpty: "No tienes compras a meses pendientes en esta tarjeta.",
    newInstallment: "Nueva compra a plazos",
    viewInstallments: "Ver compras a plazos",
    installmentProgress: (paid: number, total: number) => `${String(paid)} de ${String(total)} mensualidades`,
    installmentRemaining: (remaining: string, monthly: string) => `Restan ${remaining} · ${monthly} por mes`,
    installmentNext: (date: string, amount: string) => `Próximo cargo ${date} · ${amount}`,
    registerMovement: "Registrar movimiento",
    installmentsSummary: (total: string, count: number) =>
        `${total} · ${count === 1 ? "1 compra" : `${String(count)} compras`}`,
    showInstallments: "Mostrar",
    hideInstallments: "Ocultar",
    installmentsTotal: (amount: string) => `Próximas parcialidades: ${amount}`,
} as const;

export const ACCOUNT_MESSAGES: ValidationMessageSet = {
    fields: {
        name: {
            required: NAME_REQUIRED,
            invalid_type: NAME_REQUIRED,
            min_length: NAME_REQUIRED,
            max_length: (n) => `El nombre admite hasta ${n} caracteres.`,
        },
        creditLimitInCents: {
            required: LIMIT_INVALID,
            invalid_type: LIMIT_INVALID,
            min_value: LIMIT_INVALID,
            max_value: "El límite de crédito es demasiado grande.",
        },
        cutOffDay: {
            required: CUT_OFF_INVALID,
            invalid_type: CUT_OFF_INVALID,
            min_value: CUT_OFF_INVALID,
            max_value: CUT_OFF_INVALID,
        },
        paymentDueDays: {
            invalid_type: PAYMENT_DAYS_INVALID,
            min_value: PAYMENT_DAYS_INVALID,
            max_value: PAYMENT_DAYS_INVALID,
        },
        cutOffDayPurchaseCycle: {
            invalid_type: CYCLE_INVALID,
            invalid_value: CYCLE_INVALID,
        },
    },
    fieldFallbacks: {
        name: NAME_REQUIRED,
        creditLimitInCents: LIMIT_INVALID,
        cutOffDay: CUT_OFF_INVALID,
        paymentDueDays: PAYMENT_DAYS_INVALID,
        cutOffDayPurchaseCycle: CYCLE_INVALID,
    },
};
