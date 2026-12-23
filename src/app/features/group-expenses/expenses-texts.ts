import type { ExpenseRejectionReason, ValidationMessageSet } from "@app/core/api";
import { formatMoney } from "@app/shared";
import { EXPENSE_DISCARD_TEXTS } from "./expense-discard-texts";

const DESCRIPTION_REQUIRED = "Escribe la descripción del gasto.";
const AMOUNT_INVALID = "Escribe un monto mayor que cero.";
const CATEGORY_INVALID = "Elige una categoría.";
const PAYER_INVALID = "Elige quién pagó.";
const DATE_INVALID = "Escribe una fecha válida.";

export const EXPENSE_TEXTS = {
    routeTitles: {
        list: "Gastos del grupo · Zephyrus",
        create: "Registrar gasto del grupo · Zephyrus",
        edit: "Editar gasto del grupo · Zephyrus",
        detail: "Detalle del gasto · Zephyrus",
    },
    listKicker: (household: string) => `Hogar · ${household}`,
    listKickerFallback: "Hogar",
    listTitle: "Gastos del grupo",
    shellTitle: "Gastos del grupo",
    backToHome: "Volver a hogar",
    listSubtitle: "Sin cuentas privadas visibles.",
    listRegion: "Lista de gastos del grupo",
    addExpense: "Agregar gasto",
    history: "Historial cronológico",
    retry: "Reintentar",
    readOnlyNotice: "Tu rol en este hogar es de solo lectura: no puedes registrar gastos.",

    noHouseTitle: "Todavía no tienes un hogar",
    noHouseMessage: "Crea un grupo o pide que te agreguen a uno para registrar gastos compartidos.",
    goToGroup: "Ir a Grupo familiar",
    emptyTitle: (label: string) => `No hay gastos en ${label}`,
    emptyAllTitle: "Todavía no hay gastos",
    emptyMessage: "Registra el primer gasto compartido del hogar.",
    emptyReaderMessage: "Cuando alguien registre un gasto, aparecerá aquí.",
    emptyFilteredTitle: "Ningún gasto coincide con estos filtros",
    emptyFilteredMessage: "Prueba con otro mes o con otra categoría.",
    clearFilters: "Limpiar filtros",

    totalMonthDesktop: "Total del mes:",
    totalMonthMobile: "Total del mes",
    totalOfCategory: (category: string) => `Total de ${category}`,
    totalAll: "Total",
    totalUnavailable: "—",

    paidYou: "Pagaste tú",
    paidBy: (name: string) => `Pagó ${name}`,
    yourShare: (amount: string) => `Tu parte: ${amount}`,
    notParticipating: "No participas",

    filtersLabel: "Filtros de gastos",
    period: "Periodo",
    previousMonth: "Mes anterior",
    nextMonth: "Mes siguiente",
    allPeriods: "Todos",
    currentMonth: "Mes en curso",
    category: "Categoría",
    allCategories: "Todas",

    backToList: "Volver a gastos",
    notFoundTitle: "No encontramos este gasto",
    notFoundMessage: "Puede que ya no exista o que no tengas acceso a él.",
    paidByLabel: "Pagó",
    you: "Tú",
    yourShareLabel: "Tu parte",
    notParticipatingHere: "No participas en este gasto",
    participationsTitle: "Participaciones",
    participationsRegion: "Participaciones",
    summaryRegion: "Resumen del gasto",
    detailShellTitle: "Detalle del gasto",
    paidTag: "(pagó)",
    youTag: "(tú)",
    total: "Total",

    formTitle: "Registrar gasto compartido",
    formSubtitle: (household: string) => `Se registrará en ${household}.`,
    description: "Descripción",
    descriptionPlaceholder: "Ej. Súper de la quincena",
    registerBlockedTitle: "No puedes registrar gastos",
    editBlockedTitle: "No puedes editar este gasto",
    amount: "Monto total",
    categoryField: "Categoría",
    categoryPlaceholder: "Elige una categoría",
    date: "Fecha",
    notes: "Notas",
    notesHint: "Opcional, hasta 1000 caracteres.",
    payer: "Quién pagó",
    payerPlaceholder: "Elige quién pagó",
    youPay: "Pagas tú este gasto.",
    submit: "Guardar gasto del grupo",
    submitting: "Guardando…",
    cancel: "Cancelar",
    registered: "Gasto registrado.",
    descriptionRequired: DESCRIPTION_REQUIRED,
    amountRequired: AMOUNT_INVALID,
    categoryRequired: CATEGORY_INVALID,
    payerRequired: PAYER_INVALID,
    dateInvalid: DATE_INVALID,
    loadFailed: "No pudimos cargar los datos del hogar.",
    categoriesFailed: "No pudimos cargar las categorías.",
    householdChanged: "Cambiaste de hogar: revisa quién paga y cómo se divide.",
    forbiddenPayer: "Solo quien administra el hogar puede registrar gastos pagados por otra persona.",
    forbiddenRole: "Tu rol en este hogar no permite registrar gastos.",
    unprocessable:
        "No se pudo registrar el gasto: revisa que la categoría exista, que todas las personas sigan en el hogar y que la división sume el total.",
    householdGone: "No encontramos este hogar.",

    editTitle: "Editar gasto compartido",
    editSubtitle: (folio: string) => `Corrige los datos del gasto ${folio}.`,
    payerFixedHint: "Quien pagó no se puede cambiar.",
    updateFailed: "No pudimos guardar los cambios. Inténtalo de nuevo.",
    saveChanges: "Guardar cambios",
    updated: "Gasto actualizado.",
    editAction: "Editar",
    registerDebtAction: "Registrar deuda de este gasto",
    debtsTitle: "Deudas del hogar de este gasto",
    debtsRegion: "Deudas del hogar de este gasto",
    deleteAction: "Eliminar",
    actionsRegion: "Acciones del gasto",
    deleteTitle: "¿Eliminar este gasto?",
    deleteMessage: (description: string, amount: string) =>
        `Se eliminará «${description}» por ${amount} y sus participaciones. Es irreversible y actualiza los saldos del hogar.`,
    deleteConfirm: "Eliminar",
    deleteCancel: "Conservar",
    deleted: "Gasto eliminado.",
    deleting: "Eliminando…",
    deleteConflict: "No se puede eliminar este gasto porque tiene deudas del hogar pendientes.",
    updateConflict: "No se puede guardar este cambio porque deja deudas del hogar sin respaldo.",
    deleteForbidden: "Solo quien pagó o quien administra el hogar puede eliminar este gasto.",
    updateForbidden: "Solo quien pagó o quien administra el hogar puede editar este gasto.",
    deleteGone: "Este gasto ya no existe.",
    deleteFailed: "No pudimos eliminar el gasto. Inténtalo de nuevo.",
    updateUnprocessable:
        "No se pudo guardar: revisa que la categoría exista, que todas las personas sigan en el hogar y que la división sume el total.",
    editReadOnlyNotice: "No puedes editar este gasto con tu rol en el hogar.",
    unknownResult:
        "No pudimos confirmar si el gasto se guardó. Puedes volver a enviarlo: si ya estaba guardado, no se duplicará.",
    expenseReplayConflict:
        "Este envío ya se había guardado y el gasto cambió o se eliminó. Revisa la lista antes de volver a enviarlo.",
    viewExpenses: "Ver gastos",
    ...EXPENSE_DISCARD_TEXTS,

    splitTitle: "División",
    splitTypeLabel: "Tipo de división",
    equalOption: "Partes iguales",
    customOption: "Personalizada",
    splitMembers: "Quién participa",
    participates: (name: string) => `${name} participa`,
    amountOf: (name: string) => `Monto de ${name}`,
    exact: "División exacta",
    mustSum: (total: string) => `La división debe sumar ${total}`,
    currentSum: (sum: string) => `Suma actual: ${sum}`,
    missing: (amount: string) => `Faltan ${amount}`,
    over: (amount: string) => `Sobran ${amount}`,
    centsNote: "Los centavos que sobran se asignan a los primeros de la lista.",
    get zeroShare() {
        return `Cada persona debe recibir al menos ${formatMoney(1)}.`;
    },
    noneMarked: "Elige al menos una persona para dividir el gasto.",
    tooMany: "Un gasto admite hasta 200 personas.",
    missingAmount: (name: string) => `Escribe lo que corresponde a ${name}.`,
    enterTotal: "Escribe el monto total para ver cómo se divide.",
    unmarkedShare: "—",
    participantsRejected: "Revisa quién participa en la división.",
} as const;

export const REJECTION_TEXTS = {
    split_mismatch: (total: string) => `La división debe sumar ${total}.`,
    unknown_category: "Esa categoría ya no existe. Elige otra.",
    not_a_member_payer: "Quien pagó ya no pertenece al hogar. Elige a otra persona.",
    not_a_member: (name: string) => `${name} ya no pertenece al hogar.`,
    group_deleted: "Este hogar ya no existe.",
    unknown_shopping_list: "La lista de compras ya no existe en este hogar.",
    split_required: "Si cambias el monto, vuelve a dividir el gasto.",
    get share_below_minimum() {
        return EXPENSE_TEXTS.zeroShare;
    },
} as const satisfies Record<ExpenseRejectionReason | "not_a_member_payer", string | ((argument: string) => string)>;

export const EXPENSE_MESSAGES: ValidationMessageSet = {
    fields: {
        description: {
            required: DESCRIPTION_REQUIRED,
            invalid_type: DESCRIPTION_REQUIRED,
            min_length: DESCRIPTION_REQUIRED,
            max_length: "La descripción admite hasta 200 caracteres.",
        },
        amountInCents: {
            required: AMOUNT_INVALID,
            invalid_type: AMOUNT_INVALID,
            min_value: AMOUNT_INVALID,
            max_value: "El monto es demasiado grande.",
        },
        categoryId: {
            required: CATEGORY_INVALID,
            invalid_type: CATEGORY_INVALID,
            invalid_format: CATEGORY_INVALID,
        },
        date: {
            invalid_type: DATE_INVALID,
            invalid_format: DATE_INVALID,
        },
        notes: {
            min_length: "Escribe una nota o déjala vacía.",
            max_length: "Las notas admiten hasta 1000 caracteres.",
        },
        paidBy: {
            invalid_type: PAYER_INVALID,
            invalid_format: PAYER_INVALID,
        },
    },
    fieldFallbacks: {
        description: "Revisa la descripción del gasto.",
        amountInCents: AMOUNT_INVALID,
        categoryId: CATEGORY_INVALID,
        date: DATE_INVALID,
        notes: "Revisa las notas del gasto.",
        paidBy: PAYER_INVALID,
    },
};
