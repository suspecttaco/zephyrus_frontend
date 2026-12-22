import type { ValidationMessageSet } from "@app/core/api";
import { amountExample } from "@app/shared";

const amountInvalid = () => `Escribe un monto mayor que cero, por ejemplo ${amountExample(125050)}.`;
const DESCRIPTION_MAX = "La descripción admite hasta 1000 caracteres.";
const CATEGORY_INVALID = "Elige una categoría de la lista.";
const DESTINATION_INVALID = "Elige la cuenta de destino.";
const DATE_INVALID = "Escribe una fecha válida.";
const TYPE_INVALID = "Elige el tipo de movimiento.";

export const MOVEMENT_TEXTS = {
    routeTitles: {
        create: "Nuevo movimiento · Zephyrus",
        edit: "Editar movimiento · Zephyrus",
        all: "Movimientos · Zephyrus",
    },
    discardTitle: "¿Descartar el movimiento?",
    discardMessage: "Los datos del movimiento no se han guardado.",
    discardConfirm: "Descartar",
    discardCancel: "Seguir editando",

    sectionTitle: (name: string) => `Movimientos de ${name}`,
    count: (total: number) => (total === 1 ? "1 movimiento" : `${String(total)} movimientos`),
    resultCount: (total: number) => (total === 1 ? "1 resultado" : `${String(total)} resultados`),
    register: "Registrar movimiento",
    transfer: "Transferir",
    listRegion: "Lista de movimientos",
    emptyTitle: "Esta cuenta aún no tiene movimientos",
    emptyMessage: "Registra un ingreso, un egreso o una transferencia para empezar.",
    emptyReaderMessage: "Cuando haya movimientos, aparecerán aquí.",
    noResultsTitle: "Ningún movimiento coincide con los filtros",
    noResultsMessage: "Prueba con otro tipo, categoría o rango de fechas.",
    otherAccount: "otra cuenta",
    transferTo: (name: string) => `Transferencia a ${name}`,
    transferFrom: (name: string) => `Transferencia de ${name}`,
    incomeOf: (amount: string) => `Ingreso de ${amount}`,
    expenseOf: (amount: string) => `Egreso de ${amount}`,
    transferSentOf: (amount: string) => `Transferencia enviada de ${amount}`,
    transferReceivedOf: (amount: string) => `Transferencia recibida de ${amount}`,
    receivableTo: (name: string) => `Por cobrar a ${name}`,
    receivableToMany: (count: number) => `Por cobrar a ${String(count)} personas`,
    reimbursement: "Cobro de deuda",
    cashLoan: "Préstamo en efectivo",
    viewReceivable: (name: string) => `Por cobrar a ${name}: ver la deuda`,
    viewReceivableOf: (name: string) => `Ver la deuda de ${name}`,
    viewReceivableMany: "Deudas por cobrar de este movimiento",
    viewReimbursement: "Cobro de deuda: ver la deuda",
    viewCashLoan: "Préstamo en efectivo: ver la deuda",
    shownOf: (shown: number, total: number) =>
        `Mostrando ${String(shown)} de ${String(total)} ${total === 1 ? "movimiento reciente" : "movimientos recientes"}`,
    pagerLabel: "Paginación de movimientos",
    pagerPrevious: "Anterior",
    pagerNext: "Siguiente",
    pagerPage: (page: number) => `Página ${String(page)}`,
    pagerStatus: (page: number, total: number) => `Página ${String(page)} de ${String(total)}`,
    filtersGroup: "Filtrar movimientos",
    registerDebtAction: "Registrar deuda",
    registerDebtLabel: "Registrar deuda por cobrar",
    registerDebtHint: "¿Lo pagaste por otra persona?",
    registerDebtLink: "Regístralo como deuda por cobrar.",

    filtersLabel: "Tipo de movimiento",
    filterAll: "Todos",
    filterIncome: "Ingresos",
    filterExpense: "Egresos",
    filterTransfer: "Transferencias",
    moreFilters: "Más filtros",
    moreFiltersCount: (count: number) => `Más filtros (${String(count)})`,
    category: "Categoría",
    allCategories: "Todas",
    from: "Desde",
    to: "Hasta",
    clearFilters: "Limpiar filtros",
    rangeInvalid: "La fecha inicial no puede ser posterior a la final.",
    paginationLabel: "Paginación de movimientos",

    allTitle: "Movimientos",
    allSubtitle: "Todos tus movimientos, de todas tus cuentas.",
    allListTitle: "Lista de movimientos",
    allEmptyTitle: "Aún no tienes movimientos",
    allEmptyMessage: "Registra un ingreso, un egreso o una transferencia para empezar.",
    searchLabel: "Buscar en la descripción",
    searchPlaceholder: "Ej. súper, renta, quincena",
    accountsLabel: "Cuentas",
    accountsLimit: "Puedes elegir hasta 20 cuentas",
    accountsAllHint: "Sin selección se muestran todas las cuentas.",
    windowLimit: "Solo se pueden recorrer los primeros 20 020 resultados; acota con fechas o filtros.",
    totalsRegion: "Totales del filtro",
    totalsIncome: "Ingresos",
    totalsExpense: "Egresos",
    totalsNet: "Balance",
    totalsTransfer: "Transferencias",
    totalsMonthIncome: "Ingresos del mes",
    totalsMonthExpense: "Egresos del mes",
    totalsMonthNet: "Balance del mes",
    totalsMonthRegion: "Totales del mes",
    totalsCount: (count: number) => (count === 1 ? "1 movimiento" : `${String(count)} movimientos`),
    transferBetween: (from: string, to: string) => `${from} → ${to}`,
    transferGlobalOf: (amount: string, from: string, to: string) => `Transferencia de ${amount} de ${from} a ${to}`,
    createAccountFirst: "Primero crea una cuenta",

    unifiedTitle: "Movimientos y compras a plazos",
    unifiedSubtitle:
        "Consulta tus ingresos, egresos y transferencias, o revisa todas tus compras a meses sin intereses en todas tus tarjetas.",
    unifiedKicker: (movements: number | null, plans: number | null) => {
        const first = movements === null ? "" : movements === 1 ? "1 movimiento" : `${String(movements)} movimientos`;
        const second =
            plans === null
                ? ""
                : plans === 1
                  ? "1 compra a plazos activa"
                  : `${String(plans)} compras a plazos activas`;
        return [first, second].filter((part) => part !== "").join(" · ");
    },
    tabsLabel: "Vistas unificadas de movimientos y compras a plazos",
    tabMovements: (count: number | null) => (count === null ? "Movimientos" : `Movimientos (${String(count)})`),
    tabInstallments: (count: number | null) =>
        count === null ? "Compras a plazos" : `Compras a plazos (${String(count)})`,
    newInstallmentPurchase: "Nueva compra a plazos",
    summaryLabel: "Resumen de movimientos",
    netBalance: "Balance neto",
    netNote: "Ingresos menos egresos",
    metricWithCount: (label: string, count: number) => `${label} (${String(count)})`,
    searchAria: "Buscar en la descripción",
    searchPlaceholderDesktop: "Buscar en la descripción (ej. súper, renta, quincena)",
    searchPlaceholderPhone: "Buscar (ej. súper, renta, quincena)",
    shownOfGlobal: (shown: number, total: number) =>
        `Mostrando ${String(shown)} de ${String(total)} ${total === 1 ? "movimiento" : "movimientos"}`,
    loadingPage: "Cargando movimientos",

    formTitle: "Nuevo movimiento",
    formSubtitle: "Registra un ingreso, un egreso o una transferencia entre tus cuentas.",
    typeLabel: "Tipo de movimiento",
    typeIncome: "Ingreso",
    typeExpense: "Egreso",
    typeTransfer: "Transferencia",
    amount: "Monto",
    description: "Descripción",
    descriptionHint: "Opcional.",
    origin: "Cuenta de origen",
    destination: "Cuenta de destino",
    destinationPlaceholder: "Elige una cuenta",
    formCategory: "Categoría",
    noCategory: "Sin categoría",
    date: "Fecha",
    cancel: "Cancelar",
    submit: {
        INCOME: "Registrar ingreso",
        EXPENSE: "Registrar egreso",
        TRANSFER: "Registrar transferencia",
    },
    submitting: "Registrando…",
    registered: "Movimiento registrado.",
    available: "Disponible",
    balanceLabel: "Saldo",
    transferNeedsTwo: "Necesitas al menos dos cuentas para transferir.",
    noAccountsTitle: "Primero crea una cuenta",
    noAccountsMessage: "Necesitas al menos una cuenta para registrar movimientos.",
    createAccount: "Crear cuenta",
    backToAccounts: "Volver a cuentas",

    get amountRequired() {
        return amountInvalid();
    },
    originRequired: "Elige la cuenta de origen.",
    destinationRequired: DESTINATION_INVALID,
    destinationSame: "La cuenta de destino debe ser distinta de la de origen.",
    descriptionTooLong: DESCRIPTION_MAX,
    dateInvalid: DATE_INVALID,
    reviewData: "Revisa los datos e inténtalo de nuevo.",
    accountGone: "La cuenta ya no existe.",
    insufficientFunds: (account: string, available: string | null) =>
        available === null
            ? `Saldo insuficiente en «${account}».`
            : `Saldo insuficiente en «${account}». Disponible: ${available}.`,
    insufficientFundsField: "El monto es mayor que el saldo disponible.",
    creditExceeded: (account: string, available: string | null) =>
        available === null
            ? `Excede el límite de crédito de «${account}».`
            : `Excede el límite de crédito de «${account}». Crédito disponible: ${available}.`,
    creditExceededField: "El monto es mayor que el crédito disponible.",

    editTitle: "Editar movimiento",
    editSubtitle: "Corrige los datos del movimiento; los saldos se ajustan solos.",
    editAction: "Editar",
    editLabel: "Editar movimiento",
    deleteAction: "Eliminar",
    deleteLabel: "Eliminar movimiento",
    rowActions: "Acciones del movimiento",
    saveChanges: "Guardar cambios",
    savingChanges: "Guardando…",
    updated: "Movimiento actualizado.",
    deleted: "Movimiento eliminado.",
    deleteTitle: "¿Eliminar este movimiento?",
    deleteMessage: (label: string, amount: string) =>
        `Se eliminará «${label}» por ${amount}. Es irreversible y actualiza el saldo de tus cuentas.`,
    deleteConfirm: "Eliminar",
    deleteCancel: "Conservar",
    deleteBlocked: {
        transfer: "Una transferencia no se puede eliminar; edítala o registra una transferencia en sentido contrario.",
        cash_loan: "Un préstamo en efectivo está ligado a una deuda y no se puede eliminar.",
        reimbursement: "Un cobro de deuda no se puede eliminar.",
        receivable: "Este movimiento tiene deudas por cobrar y no se puede eliminar.",
    },
    descriptionOnlyNote: "Solo la descripción de un préstamo en efectivo se puede editar.",
    lockedTypeNote: "El tipo se queda en egreso: el movimiento está ligado a un pago recurrente o a una deuda.",
    receivableNote:
        "Este movimiento tiene deudas por cobrar: la cuenta y el tipo no cambian, y un monto menor al ligado se rechaza.",
    editBlockedTitle: "Este movimiento no se puede editar",
    editBlockedMessage: "Un cobro de deuda se administra desde la deuda que lo originó.",
    editNotFoundTitle: "No encontramos este movimiento",
    editNotFoundMessage: "Puede que ya no exista, que sea muy antiguo o que no tengas acceso a él.",
    backToMovements: "Volver a movimientos",
    conflictEdit: "Este movimiento no se puede modificar por una regla del negocio (compra a plazos, deuda o cobro).",
    conflictDelete:
        "Este movimiento no se puede eliminar por una regla del negocio (compra a plazos, deuda o transferencia).",
    deleteGone: "El movimiento ya no existe.",
    deleteFailed: "No pudimos eliminar el movimiento. Inténtalo de nuevo.",
} as const;

export const MOVEMENT_MESSAGES: ValidationMessageSet = {
    fields: {
        amountInCents: {
            required: amountInvalid,
            invalid_type: amountInvalid,
            min_value: amountInvalid,
            max_value: "El monto es demasiado grande.",
        },
        description: {
            required: "Escribe una descripción o déjala vacía.",
            invalid_type: "La descripción debe ser texto.",
            max_length: DESCRIPTION_MAX,
        },
        category: {
            invalid_type: CATEGORY_INVALID,
            invalid_value: CATEGORY_INVALID,
        },
        destinationAccountId: {
            required: DESTINATION_INVALID,
            invalid_type: DESTINATION_INVALID,
            invalid_format: DESTINATION_INVALID,
            transfer_destination_invalid: "Elige una cuenta de destino distinta de la de origen.",
        },
        date: {
            invalid_type: DATE_INVALID,
            invalid_format: DATE_INVALID,
        },
        type: {
            required: TYPE_INVALID,
            invalid_type: TYPE_INVALID,
            invalid_value: TYPE_INVALID,
        },
    },
    fieldFallbacks: {
        get amountInCents() {
            return amountInvalid();
        },
        description: DESCRIPTION_MAX,
        category: CATEGORY_INVALID,
        destinationAccountId: DESTINATION_INVALID,
        date: DATE_INVALID,
        type: TYPE_INVALID,
    },
};
