import type { ValidationMessageSet } from "@app/core/api";

const AMOUNT_INVALID = "Escribe un monto mayor que cero, por ejemplo 1,250.50.";
const DESCRIPTION_MAX = "La descripción admite hasta 1000 caracteres.";
const CATEGORY_INVALID = "Elige una categoría de la lista.";
const DESTINATION_INVALID = "Elige la cuenta de destino.";
const DATE_INVALID = "Escribe una fecha válida.";
const TYPE_INVALID = "Elige el tipo de movimiento.";

export const MOVEMENT_TEXTS = {
    routeTitles: { create: "Nuevo movimiento · Zephyrus", all: "Movimientos · Zephyrus" },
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

    amountRequired: AMOUNT_INVALID,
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
} as const;

export const MOVEMENT_MESSAGES: ValidationMessageSet = {
    fields: {
        amountInCents: {
            required: AMOUNT_INVALID,
            invalid_type: AMOUNT_INVALID,
            min_value: AMOUNT_INVALID,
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
        amountInCents: AMOUNT_INVALID,
        description: DESCRIPTION_MAX,
        category: CATEGORY_INVALID,
        destinationAccountId: DESTINATION_INVALID,
        date: DATE_INVALID,
        type: TYPE_INVALID,
    },
};
