import type { ValidationMessageSet } from "@app/core/api";
import { amountExample } from "@app/shared/format/money-hints";
import { INSTALLMENT_DISCARD_TEXTS } from "./installment-discard-texts";

const plural = (count: number, one: string, many: string) => (count === 1 ? one : many);

const CARD_REQUIRED = "Elige la tarjeta de crédito.";
const DESCRIPTION_REQUIRED = "Escribe qué compraste.";
const DESCRIPTION_MAX = "La descripción admite hasta 1000 caracteres.";
const amountInvalid = () => `Escribe un monto mayor que cero, por ejemplo ${amountExample(125050)}.`;
const AMOUNT_TOO_LARGE = "El monto es demasiado grande.";
const INSTALLMENTS_INVALID = "Escribe un número entero de mensualidades entre 1 y 120.";
const POSTED_INVALID = "Escribe una fecha válida.";
const CATEGORY_INVALID = "Elige una categoría válida.";
const COUNT_INVALID = "Elige un número entero de mensualidades, de 1 en adelante.";
const MONTHLY_MISMATCH = "La mensualidad no coincide con el monto entre las mensualidades. Vuelve a intentarlo.";

export const INSTALLMENT_TEXTS = {
    routeTitles: {
        list: "Tarjetas y compras a plazos · Zaldeo",
        detail: "Compra a plazos · Zaldeo",
    },
    ...INSTALLMENT_DISCARD_TEXTS,
    routeTitle: "Nueva compra a plazos",
    newPurchase: "Nueva compra a plazos",
    cardLabel: "Tarjeta",
    noCardsTitle: "Primero crea una tarjeta de crédito",
    noCardsMessage: "Las compras a meses se registran sobre una tarjeta de crédito.",
    noCardsReaderMessage: "Cuando haya tarjetas de crédito, aparecerán aquí.",
    createCard: "Crear tarjeta de crédito",

    activePlans: (count: number) =>
        count === 0 ? "Sin planes activos" : `${String(count)} ${plural(count, "plan activo", "planes activos")}`,

    purchaseCount: (total: number) => `${String(total)} ${plural(total, "compra", "compras")}`,
    statusActive: "Activas",
    statusFinished: "Terminadas",
    statusAll: "Todas",
    listRegion: "Lista de compras a plazos",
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

    advance: "Adelantar",
    cancelPlan: "Cancelar plan",
    cancelTitle: (description: string) => `¿Cancelar «${description}»?`,
    cancelMessage: (card: string, description: string) =>
        `Se libera el crédito reservado y se abona a «${card}» lo ya cargado o adelantado con un movimiento «Reembolso: ${description}». Los cargos hechos no se borran. Esta acción no se puede deshacer.`,
    cancelKeep: "Conservar plan",
    cancelled: "Plan cancelado. El reembolso aparece en los movimientos de la tarjeta.",
    notActive: "Esta compra ya no está activa.",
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
    onlyOneLeft: "Solo queda una mensualidad: adelántala por mensualidades.",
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

    formSubtitle: "Reserva tu crédito y se cobra mes a mes.",
    formSubtitleCycle: "La primera mensualidad se carga hoy y las demás al inicio de cada ciclo.",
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

    postedDate: "Fecha de asiento",
    postedHint: "Opcional. Llénala si el banco la asentó otro día.",
    postedInvalid: POSTED_INVALID,
    postedRange: (min: string, max: string) => `La fecha de asiento debe estar entre ${min} y ${max}.`,
    formSubtitlePosted: "Las mensualidades ya vencidas se cargan al registrar, cada una en su ciclo.",
    formSubtitleFuture: (date: string) =>
        `La primera mensualidad se carga el ${date} y las demás al inicio de cada ciclo.`,
    warningClosed: "Esto cambia los cargos de un estado de cuenta ya cerrado.",
    warningPaid: "Ese estado ya estaba pagado: puede quedar saldo a favor o un importe pendiente nuevo.",
    warningBalance: (amount: string) => `La tarjeta quedaría con ${amount} de saldo a favor.`,
    submitAnyway: "Registrar de todos modos",

    postingLine: (date: string) => `Fecha de asiento: ${date}`,
    changePosting: "Cambiar fecha de asiento",
    reviewChanges: "Revisar cambios",
    reviewing: "Revisando…",
    saveDate: "Guardar fecha",
    savingDate: "Guardando…",
    movedLine: (number: number, amount: string, from: string, to: string) =>
        `Mensualidad ${String(number)} (${amount}): del ${from} al ${to}.`,
    removedLine: (number: number, amount: string, date: string) =>
        `Mensualidad ${String(number)} (${amount}): se deshace el cargo del ${date} y vuelve a reservado.`,
    createdLine: (number: number, amount: string, date: string) =>
        `Mensualidad ${String(number)} (${amount}): se carga con fecha ${date}.`,
    nextChargeLine: (date: string) => `Próximo cargo: ${date}.`,
    willSettle: "La compra queda liquidada.",
    willReactivate: "La compra vuelve a estar activa.",
    reviewRegion: "Cambios al guardar la fecha",
    postingSaved: "Fecha de asiento actualizada.",
    postingCategoryArchived:
        "La compra volvería a estar activa y su categoría está archivada. Cambia o quita la categoría en «Editar compra» y vuelve a intentarlo.",

    category: "Categoría",
    noCategory: "Sin categoría",
    editPurchase: "Editar compra",
    editTitle: "Editar compra a plazos",
    editSubtitle: "Si cambias el monto o las mensualidades, lo revisas antes de guardar.",
    nameChangesMovements: "El nombre cambia también en sus movimientos.",
    categoryChangesCharges: "La categoría cambia también en los cargos ya hechos.",
    cancelledOnlyTexts: "La compra está cancelada: solo puedes cambiar la descripción y la categoría.",
    reactivationArchived: "Esta compra volvería a estar activa y su categoría está archivada. Elige otra o quítala.",
    saveChanges: "Guardar cambios",
    saving: "Guardando…",
    purchaseUpdated: "Compra actualizada.",
    purchaseChanged: "La compra cambió. Revisa de nuevo.",
    editForbidden: "No tienes permiso para editar esta compra.",
    backToEdit: "Volver a editar",
    saveAnyway: "Guardar de todos modos",
    editReviewRegion: "Cambios al guardar la compra",
    monthlyChange: (from: string, to: string) => `Mensualidades: de ${from} a ${to}.`,
    totalChange: (from: string, to: string) => `Monto total: de ${from} a ${to}.`,
    cardDebtUp: (amount: string) => `La deuda de la tarjeta sube ${amount}.`,
    cardDebtDown: (amount: string) => `La deuda de la tarjeta baja ${amount}.`,
    cardDebtSame: "La deuda de la tarjeta no cambia.",
    resultingCredit: (amount: string) => `Crédito disponible resultante: ${amount}.`,
    coveredLine: (done: number, total: number, detail: string) =>
        `Cubiertas ${String(done)} de ${String(total)}: ${detail}.`,
    noChargeChanges: "No cambia ningún cargo ya hecho.",
    adjustedLine: (number: number, from: string, to: string, date: string) =>
        `Mensualidad ${String(number)}: de ${from} a ${to} (cargo del ${date}).`,
    deletedLine: (number: number, amount: string, date: string) =>
        `Mensualidad ${String(number)} (${amount}): se elimina el cargo del ${date}.`,
    negativeCredit: (amount: string, hasBalance: boolean) =>
        `Tu crédito disponible quedará en ${amount}: la tarjeta no admitirá gastos nuevos hasta que los cargos consuman lo reservado.${hasBalance ? " El saldo a favor no amplía el límite." : ""}`,

    debtsTitle: "Deudas de contactos",
    contactFallback: "Contacto",
    debtFigures: (amount: string, collected: string, status: string) =>
        `Importe actual: ${amount} · Cobrado: ${collected} · ${status}`,
    adjustDebts: "Ajustar deudas",
    debtAmount: (name: string, concept: string) => `Nuevo importe de ${name} · ${concept}`,
    debtWillSettle: "Quedará liquidada.",
    debtBelowCollected: (collected: string) => `No puede ser menor que lo que ya te pagaron: ${collected}.`,
    debtExcess: (excess: string) =>
        `Las deudas de esta compra suman ${excess} más que el nuevo total. Ajústalas para guardar.`,
    debtFloor: (minimum: string) =>
        `El total no puede bajar de ${minimum}: ya cobraste o liquidaste deudas de esta compra.`,
    blockingDebt: (name: string, concept: string, amount: string, settled: boolean) =>
        `${name} · ${concept}: ${settled ? "liquidada por" : "ya cobraste"} ${amount}.`,
    cancelFromContacts: "Las deudas activas sin cobros también pueden anularse desde Contactos.",
    debtsChanged: "Las deudas de la compra cambiaron. Revisa de nuevo.",
    advancesExceed: (minimum: string) => `Con lo que ya adelantaste, el total no puede bajar de ${minimum}.`,
    editCreditLimit: (available: string | null) =>
        available === null
            ? "La tarjeta no tiene crédito para este aumento."
            : `La tarjeta no tiene crédito para este aumento. Disponible: ${available}.`,
    editCreditLimitField: "El aumento es mayor que el crédito disponible.",
    unidentifiedCharges:
        "No pudimos identificar las mensualidades cargadas; solo puedes cambiar la descripción y la categoría.",
} as const;

export const NO_CUT_OFF_REASON = "the card has no cut-off day";

export const RESCHEDULE_CONFLICTS: Readonly<Record<string, string>> = {
    "the purchase is cancelled": "La compra está cancelada: su fecha de asiento ya no se puede cambiar.",
    "the purchase has advanced installments":
        "La compra tiene mensualidades adelantadas: su fecha de asiento ya no se puede cambiar.",
    [NO_CUT_OFF_REASON]: "La tarjeta no tiene día de corte.",
    "the charged installments cannot be identified":
        "No pudimos identificar las mensualidades cargadas de esta compra; la fecha no se puede cambiar.",
};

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
        category: {
            invalid_type: CATEGORY_INVALID,
        },
        postedDate: {
            invalid_type: POSTED_INVALID,
            invalid_format: POSTED_INVALID,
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
