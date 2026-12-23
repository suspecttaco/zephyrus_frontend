import type { ValidationMessageSet } from "@app/core/api";
import type { HistoryKind, SettlementAction, WaitingHint } from "@app/core/settlements";
import type { Person } from "./people";

function plural(count: number, one: string, many: string): string {
    return count === 1 ? `1 ${one}` : `${String(count)} ${many}`;
}

// Tras «entre» el pronombre va en minúscula: «entre Mariana y tú».
const lower = (person: Person) => (person.isMe ? "tú" : person.name);

const byActor = (actor: Person) => (actor.isMe ? "ti" : actor.name);

const ANONYMOUS = /^Miembro (·[0-9a-f]{4})$/i;

// En móvil el mockup acorta «Miembro ·30ad» a «·30ad» al decir a quién se debe.
const shortName = (person: Person) => ANONYMOUS.exec(person.name)?.[1] ?? person.name;

const HISTORY_PHRASES = {
    created: (actor) => `Liquidación creada por ${byActor(actor)}`,
    instant: (actor) => `Saldada al instante por ${byActor(actor)}`,
    notified: (actor) => `Notificada por ${byActor(actor)}`,
    declared: (actor) => `Pago declarado por ${byActor(actor)}`,
    rejected: (actor) => `Pago rechazado por ${byActor(actor)}`,
    verified: (actor) => `Verificada por ${byActor(actor)}`,
    cancelled: (actor) => `Cancelada por ${byActor(actor)}`,
} satisfies Record<HistoryKind, (actor: Person) => string>;

export type PanelAction = Extract<SettlementAction, "declare" | "reject" | "cancel">;

export const SETTLEMENT_TEXTS = {
    routeTitles: {
        list: "Liquidaciones · Zephyrus",
        form: "Registrar pago · Zephyrus",
        detail: "Liquidación · Zephyrus",
    },
    title: "Saldos, plan mínimo y liquidaciones",
    help: "Saldos por pares, transferencias sugeridas para liquidar todo y seguimiento en cinco estados.",
    kicker: (household: string) => `Hogar · ${household}`,
    kickerFallback: "Hogar",
    shellTitle: "Liquidaciones",
    backToHome: "Volver a hogar",
    refresh: "Actualizar",
    noHouseTitle: "Todavía no tienes un hogar",
    noHouseMessage: "Crea un grupo o pide que te agreguen a uno para registrar pagos entre personas.",
    goToGroup: "Ir a Grupo familiar",
    readOnlyNote: "Tu rol en este hogar es de solo lectura: puedes consultar, no registrar pagos.",
    discardTitle: "¿Salir sin registrar el pago?",
    discardMessage: "Lo que escribiste se perderá.",
    discardConfirm: "Salir",
    discardCancel: "Seguir aquí",
    readOnlyForm: "Tu rol en este hogar es de solo lectura: no puedes registrar pagos.",
    you: "Tú",

    pairsTitle: "Saldos por pares",
    pairsRegion: "Saldos directos entre personas",
    pairsEmptyTitle: "No hay saldos pendientes entre personas",
    pairsEmptyMessage: "Cuando alguien deba dinero a otra persona del hogar, aparecerá aquí.",
    settle: "Saldar",
    registeredBy: (name: string) => `Lo registra ${name}`,
    owes: (debtor: Person, creditor: Person) => {
        if (debtor.isMe) {
            return `Debes a ${creditor.name}`;
        }
        return creditor.isMe ? `${debtor.name} te debe` : `${debtor.name} debe a ${creditor.name}`;
    },
    owesMobile: (debtor: Person, creditor: Person) => {
        if (debtor.isMe) {
            return `Debes a ${shortName(creditor)}`;
        }
        return creditor.isMe ? `${debtor.name} te debe` : `${debtor.name} debe a ${shortName(creditor)}`;
    },
    pair: (debtor: Person, creditor: Person) => `${debtor.name} → ${creditor.name}`,
    settleAria: (debtor: Person, creditor: Person, amount: string) =>
        `Saldar ${amount} de ${debtor.name} a ${creditor.name}`,

    planTitle: "Plan mínimo de pagos",
    planRegion: "Pagos del plan mínimo",
    planHeadline: (count: number) => plural(count, "transferencia", "transferencias"),
    planEmpty: "Todos están al corriente",
    planNote:
        "Es un plan sugerido para saldar con pocas transferencias. Solo se pueden registrar pagos entre personas que tienen saldo directo; el plan se recalcula después de cada pago.",
    markFull: "Se puede saldar directamente",
    markPartial: (amount: string) => `Saldo directo parcial: ${amount}`,
    markNone: "Sin saldo directo: se salda en pasos",
    planSettle: (amount: string) => `Saldar ${amount}`,
    partialHint: "Salda ahora lo que tiene saldo directo; el resto del plan cambiará al registrarlo.",
    stepsHint: (debtor: Person) =>
        `Este pago no se puede registrar tal cual: salda primero ${debtor.isMe ? "tus saldos por pares" : `los saldos por pares de ${debtor.name}`}.`,
    stepsLink: "Ver saldos por pares",
    directFailed: "No se pudo comprobar qué pagos se pueden saldar directamente.",

    listTitle: "Liquidaciones",
    listRegion: "Liquidaciones del hogar",
    tabsLabel: "Estado de las liquidaciones",
    tabPending: "Pendientes",
    tabClosed: "Cerradas",
    filterLabel: "Participación",
    filterAll: "Todas",
    filterPaying: "Las que pago",
    filterCollecting: "Las que cobro",
    emptyPending: "No hay liquidaciones pendientes",
    emptyPendingMessage: "Las liquidaciones nuevas aparecerán aquí hasta que se verifiquen o se cancelen.",
    emptyClosed: "Todavía no hay liquidaciones cerradas",
    emptyClosedMessage: "Las liquidaciones verificadas o canceladas aparecerán aquí.",
    emptyFiltered: "Ninguna liquidación coincide con este filtro",
    emptyFilteredMessage: "Prueba con otra participación o quita el filtro.",
    clearFilter: "Quitar filtro",
    newSettlement: "Registrar pago",
    createdOn: (date: string) => `Creada el ${date}`,
    yourTurn: {
        notify: "Te toca notificar",
        declare: "Te toca declarar el pago",
        verify: "Te toca verificar",
    },

    formTitle: "Registrar pago",
    formSubtitle: (household: string) => `Hogar: ${household}`,
    backToList: "Volver a liquidaciones",
    directBalance: (amount: string) => `Saldo directo: ${amount}`,
    modeLabel: "Cómo registrar el pago",
    modeSettle: "Saldar ahora",
    modeCreate: "Crear liquidación",
    modeSettleHelp: (creditor: Person) =>
        creditor.isMe
            ? "Queda verificado y reduce el saldo al instante. No tienes que confirmarlo y no se puede deshacer."
            : `Queda verificado y reduce el saldo al instante. ${creditor.name} no tiene que confirmarlo y no se puede deshacer.`,
    modeCreateHelp: (creditor: Person) =>
        creditor.isMe
            ? "La verás como pendiente y la notificarás; el pago se declara y tú lo verificas o lo rechazas. El saldo solo cambia al verificarse."
            : `${creditor.name} la verá como pendiente y la notificará; tú declaras el pago y ${creditor.name} lo verifica o lo rechaza. El saldo solo cambia al verificarse.`,
    amountLabel: "Monto",
    notesLabel: "Nota (opcional)",
    notesHint: "Hasta 1000 caracteres.",
    notesTooLong: "La nota no puede pasar de 1000 caracteres.",
    amountRequired: "Escribe un monto mayor a cero.",
    submitSettle: "Saldar ahora",
    submitCreate: "Crear liquidación",
    submitting: "Enviando…",
    onBehalf: (debtor: Person) => `Registras este pago en nombre de ${debtor.name}.`,
    noDirect: (debtor: Person, creditor: Person) =>
        `No hay saldo directo de ${debtor.name} a ${creditor.name}: no se puede registrar este pago.`,
    overBalance: (amount: string) => `El monto no puede superar el saldo directo de ${amount}.`,
    notAllowed: (debtor: Person) => `Solo ${debtor.name} o quien administra el hogar puede registrar este pago.`,
    invalidPair: "Esta pareja no pertenece a este hogar o no es válida.",
    confirmSettleTitle: (amount: string, creditor: Person) =>
        `¿Saldar ${amount} ${creditor.isMe ? "contigo" : `con ${creditor.name}`}?`,
    confirmSettle: "Saldar",
    confirmBack: "Volver",
    settled: (remaining: number, creditor: Person, amount: string) =>
        remaining === 0
            ? `Saldo ${creditor.isMe ? "contigo" : `con ${creditor.name}`} saldado.`
            : `Pago registrado. Quedan ${amount} por saldar ${creditor.isMe ? "contigo" : `con ${creditor.name}`}.`,
    created: "Liquidación creada.",
    unknownResult: "No sabemos si el pago se registró. Revisa Liquidaciones antes de volver a intentarlo.",
    viewSettlements: "Ver liquidaciones",
    forbidden: "Tu rol en este hogar no permite esta acción.",
    balanceChanged: (debtor: Person, creditor: Person, amount: string) =>
        `El saldo directo entre ${lower(debtor)} y ${lower(creditor)} cambió: ahora es ${amount}.`,
    balanceGone: (debtor: Person, creditor: Person) =>
        `El saldo directo entre ${lower(debtor)} y ${lower(creditor)} cambió: ya no hay saldo directo.`,
    householdGone: "Este hogar ya no existe o ya no tienes acceso.",
    unprocessable: "Alguna de las dos personas ya no pertenece al hogar.",
    amountFieldFailed: "El monto no es válido.",

    detailTitle: "Liquidación",
    summaryLabel: "Resumen de la liquidación",
    amountToSettle: "Monto a liquidar",
    creationDate: "Fecha de creación",
    stepPending: "Pendiente",
    stepNone: "—",
    noteLine: (note: string) => `Nota: ${note}`,
    rejectedLine: (note: string) => `Motivo: ${note}`,
    cancelledLine: (note: string) => `Motivo de la cancelación: ${note}`,
    declareHelp: "Declara el pago cuando hayas realizado la transferencia para pasar a revisión.",
    notFoundTitle: "No encontramos esta liquidación",
    notFoundMessage: "Puede que se haya eliminado o que no pertenezca a ninguno de tus hogares.",
    goToList: "Ir a Liquidaciones",
    stepperLabel: "Avance de la liquidación",
    actionsTitle: "Acciones",
    actingAsManager: "Actúas como administración del hogar.",
    actionLabels: {
        notify: "Notificar cobro",
        declare: "Declarar pago",
        verify: "Verificar y saldar",
        reject: "Rechazar pago",
        cancel: "Cancelar liquidación",
        remove: "Eliminar",
    } satisfies Record<SettlementAction, string>,
    panelNoteLabels: {
        declare: "Referencia del pago",
        reject: "Motivo del rechazo",
        cancel: "Motivo de la cancelación",
    } satisfies Record<PanelAction, string>,
    panelConfirm: "Confirmar",
    panelBack: "Volver",
    working: "Enviando…",
    waiting: {
        creditor_to_notify: (creditor: Person) =>
            `Esperando a que ${creditor.name} notifique el cobro: hasta entonces no puedes declarar el pago.`,
        debtor_to_declare: (debtor: Person) => `Esperando a que ${debtor.name} declare el pago.`,
        creditor_to_verify: (creditor: Person) => `Esperando a que ${creditor.name} verifique o rechace tu pago.`,
    } satisfies Record<WaitingHint, (person: Person) => string>,
    verifyTitle: "¿Verificar y saldar esta liquidación?",
    verifyMessage: (debtor: Person, creditor: Person, amount: string) =>
        `Verificar y saldar reduce el saldo directo entre ${lower(debtor)} y ${lower(creditor)} en ${amount} y no se puede deshacer.`,
    verifyConfirm: "Verificar y saldar",
    removeTitle: "¿Eliminar esta liquidación?",
    removeMessage: "Se quita de la lista y no se puede recuperar.",
    removeConfirm: "Eliminar",
    done: {
        notify: "Cobro notificado.",
        declare: "Pago declarado.",
        verify: "Liquidación verificada y saldada.",
        reject: "Pago rechazado.",
        cancel: "Liquidación cancelada.",
        remove: "Liquidación eliminada.",
    } satisfies Record<SettlementAction, string>,
    staleConflict: (status: string) => `Otra persona ya cambió esta liquidación a ${status}.`,
    balanceConflict: (debtor: Person, creditor: Person, amount: string, available: string) =>
        `No se pudo verificar: el saldo directo entre ${lower(debtor)} y ${lower(creditor)} ya no cubre ${amount} (saldo actual: ${available}). Puedes rechazar o cancelar esta liquidación.`,
    unknownConflict: "La acción ya no es posible en este estado.",
    removeConflict: "Solo se pueden eliminar liquidaciones pendientes o canceladas.",
    verifyBalanceWarning: (amount: string) =>
        `El saldo directo actual es ${amount} y ya no cubre esta liquidación: no se podrá verificar.`,
    gone: "Esta liquidación ya no existe.",
    actionUnknown: "No sabemos si la acción se completó. Actualiza la liquidación antes de volver a intentarlo.",

    historyTitle: "Historial",
    historyRegion: "Historial de transiciones",
    historyEmpty: "Sin movimientos todavía",
    historyFailed: "No se pudo cargar el historial.",
    historyPhrase: (kind: HistoryKind | null, actor: Person, from: string | null, to: string) =>
        kind === null ? `${from ?? "—"} → ${to}` : HISTORY_PHRASES[kind](actor),
    adminTag: "(administración)",
    stepMeta: (date: string, actor: string) => `${date} · ${actor}`,
} as const;

const AMOUNT_INVALID = "Escribe un monto válido mayor a cero.";

export const SETTLEMENT_MESSAGES: ValidationMessageSet = {
    fields: {
        amountInCents: {
            required: AMOUNT_INVALID,
            invalid_type: AMOUNT_INVALID,
            min_value: AMOUNT_INVALID,
            max_value: "El monto es demasiado grande.",
        },
        notes: {
            min_length: "Escribe una nota o déjala vacía.",
            max_length: "La nota admite hasta 1000 caracteres.",
        },
    },
    fieldFallbacks: {
        amountInCents: AMOUNT_INVALID,
        notes: "Revisa la nota.",
    },
};
