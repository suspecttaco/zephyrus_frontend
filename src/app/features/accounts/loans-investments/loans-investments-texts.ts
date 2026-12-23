import type { ValidationMessageSet } from "@app/core/api";
import { formatMoney } from "@app/shared";

export const LI_LIMITS = {
    loanDescription: 1000,
    investmentName: 120,
    returnDescription: 500,
    rateMaxCenti: 100_000,
} as const;

const amountInvalid = () => `Escribe un monto válido, mayor a ${formatMoney(0)}.`;
const DESCRIPTION_TOO_LONG = "La descripción puede tener hasta 1,000 caracteres.";
const RETURN_DESCRIPTION_TOO_LONG = "La descripción puede tener hasta 500 caracteres.";
const NAME_TOO_LONG = "El nombre puede tener hasta 120 caracteres.";
const RATE_INVALID = "Escribe un porcentaje entre 0 y 1,000, con a lo sumo 2 decimales.";
const MONEY_NOTICE =
    "Se descuenta del balance entre ustedes en Balances. Si este pago ya se registró como liquidación en Liquidaciones, no lo registres aquí: el balance quedaría invertido.";

function shorten(text: string, limit: number): string {
    return text.length > limit ? `${text.slice(0, limit).trimEnd()}…` : text;
}

function plural(count: number, one: string, many: string): string {
    return count === 1 ? `1 ${one}` : `${String(count)} ${many}`;
}

export const LI_TEXTS = {
    routeTitles: {
        loans: "Préstamos · Zephyrus",
        loan: "Préstamo · Zephyrus",
        investments: "Inversiones · Zephyrus",
        investment: "Inversión · Zephyrus",
    },
    working: "Procesando…",
    you: "Tú",
    household: (name: string) => `Hogar: ${name}`,
    refresh: "Actualizar",
    backToLoans: "Volver a préstamos",
    backToInvestments: "Volver a inversiones",
    cancel: "Cancelar",

    frame: {
        loansTitle: "Préstamos",
        loansHelp: "Lo que te prestaron y lo que prestaste a los miembros de tu hogar, con sus abonos.",
        investmentsTitle: "Inversiones",
        investmentsHelp:
            "Fondos que el hogar invierte en conjunto, con los aportes de cada miembro y sus rendimientos.",
        tabLoans: "Préstamos",
        tabInvestments: "Inversiones",
        registerLoan: "Registrar préstamo",
        registerInvestment: "Registrar inversión",
        readOnlyNote:
            "Tu rol en este hogar es de solo lectura: puedes consultar, no registrar ni cambiar préstamos ni inversiones.",
        noHouseTitle: "Todavía no tienes un hogar",
        noHouseMessage: "Crea un grupo o pide que te agreguen a uno para registrar préstamos e inversiones.",
        goToGroup: "Ir a Grupo familiar",
        rosterError: "No pudimos comprobar tu rol en este hogar.",
    },

    loans: {
        backToBalances: "Volver a balances",
        kicker: (name: string) => `Hogar · ${name}`,
        tabsLabel: "Vistas de préstamos",
        listTitle: "Lista de préstamos",
        listRegion: "Préstamos del hogar",
        stateLabel: "Estado de los préstamos",
        stateOptions: { activos: "Activos", pagados: "Pagados", todos: "Todos" },
        participationLabel: "Participación en los préstamos",
        participationOptions: { todos: "Todos", preste: "Los que presté", "me-prestaron": "Los que me prestaron" },
        emptyList: "Todavía no hay préstamos en este hogar",
        emptyListMessage: "Cuando alguien preste dinero a otro miembro del hogar, aparecerá aquí con sus abonos.",
        emptyFiltered: (state: "activos" | "pagados" | "todos") =>
            state === "todos" ? "No hay préstamos con estos filtros" : `No hay préstamos ${state} con estos filtros`,
        emptyFilteredMessage: "Prueba con otro estado o quita los filtros.",
        clearFilters: "Quitar filtros",
        paginationLabel: "Paginación de préstamos",
        title: (lender: string, borrower: string, description: string) => `${lender} → ${borrower} · ${description}`,
        pair: (lender: string, borrower: string) => `${lender} → ${borrower}`,
        total: (count: number) => plural(count, "préstamo", "préstamos"),
        remaining: "Saldo pendiente",
        initial: (amount: string) => `Monto inicial ${amount}`,
        paidOf: (paid: string, total: string) => `Pagado ${paid} de ${total}`,
        progressLabel: "Avance del pago",
        paidBadgeAmount: (amount: string) => `Pagado · ${amount}`,
        balancesNote: "Cada préstamo y cada abono se reflejan en el balance entre ustedes.",
        viewBalances: "Ver balances",
    },

    loanForm: {
        title: "Registrar préstamo",
        lenderLabel: "Quién presta",
        borrowerLabel: "Quién recibe",
        placeholder: "Elige a una persona",
        me: (name: string) => `${name} (Tú)`,
        descriptionHint: "Ej. Enganche de la camioneta",
        viewCreated: "Ver préstamo",
        amountLabel: "Monto",
        descriptionLabel: "Descripción",
        notice: "Este préstamo se suma al balance entre ustedes en Balances; no mueve dinero de tus cuentas.",
        lenderRequired: "Elige quién presta.",
        borrowerRequired: "Elige quién recibe.",
        distinct: "El préstamo necesita dos personas distintas.",
        get amountRequired() {
            return amountInvalid();
        },
        descriptionRequired: "Escribe una descripción.",
        descriptionTooLong: DESCRIPTION_TOO_LONG,
        submit: "Registrar préstamo",
        created: "Préstamo registrado.",
        singleMember: "Necesitas al menos otro miembro en el hogar para registrar un préstamo.",
        readOnly: "Tu rol es de solo lectura: no puedes registrar préstamos.",
        unprocessable: "Revisa los datos: las dos personas deben ser distintas y miembros del hogar.",
        generic: "No se pudo registrar. Inténtalo de nuevo.",
        forbidden: "Tu rol no permite esta acción.",
        discardTitle: "¿Descartar el préstamo?",
        discardMessage: "Lo que escribiste no se ha registrado y se perderá.",
        discardConfirm: "Descartar",
        discardCancel: "Seguir editando",
    },

    loanDetail: {
        notFoundTitle: "No encontramos este préstamo",
        notFoundMessage: "Revisa el enlace o vuelve a la lista de préstamos.",
        noAccessTitle: "No tienes acceso a este préstamo o ya no existe",
        noAccessMessage: "Puede que sea de otro hogar o que ya no esté disponible.",
        goToList: "Ir a Préstamos",
        initial: "Monto inicial",
        remaining: "Saldo pendiente",
        progressLabel: "Avance del pago",
        paidOf: (paid: string, total: string) => `Pagado ${paid} de ${total}`,
        createdOn: (date: string) => `Registrado el ${date}`,
        settledOn: (date: string) => `Pagado el ${date}`,
        settledBy: (name: string) => `Liquidado por ${name}`,
        paymentsTitle: "Abonos",
        paymentsRegion: "Abonos del préstamo",
        paymentsTotal: (count: number) => plural(count, "abono", "abonos"),
        paymentsEmpty: "Todavía no hay abonos",
        paymentsEmptyMessage: "Cada abono y la liquidación aparecerán aquí.",
        paymentsPagination: "Paginación de abonos",
        paidBy: (name: string) => `Abonó ${name}`,
        afterPayment: (amount: string) => `Saldo tras el abono: ${amount}`,
        actionsTitle: "Acciones",
        registerPayment: "Registrar abono",
        liquidate: "Liquidar",
        hints: {
            paid: "Este préstamo ya está pagado.",
            "lender-cannot-pay": "Abona quien recibió el préstamo; tú puedes liquidarlo cuando te haya pagado.",
            "borrower-cannot-liquidate": "Libera el préstamo quien lo otorgó: tú puedes registrar abonos.",
            "read-only": "Tu rol en este hogar es de solo lectura: no puedes abonar ni liquidar.",
            "not-party": "Solo quienes participan en el préstamo o administran el hogar pueden abonar o liquidar.",
        },
        payAmountLabel: "Monto del abono",
        payAll: "Pagar todo el saldo",
        payOver: (remaining: string) => `El abono no puede superar el saldo pendiente (${remaining}).`,
        get payRequired() {
            return amountInvalid();
        },
        payConfirm: "Confirmar abono",
        panelBack: "Cancelar",
        moneyNotice: MONEY_NOTICE,
        paid: "Abono registrado.",
        fullyPaid: "Préstamo pagado por completo.",
        liquidated: "Préstamo liquidado.",
        liquidateTitle: "Liquidar préstamo",
        liquidateMessage: (description: string, remaining: string) =>
            `¿Liquidar «${shorten(description, 80)}»? Se registrará un abono por el saldo pendiente (${remaining}) y el préstamo quedará pagado. Esto lo marca como pagado en Balances; no mueve dinero de tus cuentas.`,
        liquidateConfirm: "Liquidar",
        forbidden: "Tu rol no permite esta acción.",
        abono: {
            alreadyPaid: "Este préstamo ya está pagado.",
            balance: (remaining: string) => `El saldo pendiente cambió: ahora quedan ${remaining}.`,
            generic: "No se pudo registrar el abono.",
        },
        liquidation: {
            alreadyPaid: "Este préstamo ya estaba pagado.",
            generic: "No se pudo liquidar el préstamo.",
        },
    },

    investments: {
        backToGroup: "Volver al grupo",
        tabsLabel: "Vistas de préstamos e inversiones",
        listTitle: "Lista de inversiones",
        listRegion: "Inversiones del hogar",
        emptyList: "Todavía no hay inversiones en este hogar",
        emptyListMessage: "Cuando la administración registre una inversión, aparecerá aquí con sus aportes.",
        onlyAdmin: "Solo la administración del hogar registra inversiones; tú puedes aportar a las que existan.",
        paginationLabel: "Paginación de inversiones",
        total: (count: number) => plural(count, "inversión", "inversiones"),
        invested: "Total aportado",
        returns: "Rendimientos",
        expected: (rate: string) => `Rendimiento esperado ${rate} % anual`,
        statusUnknown: "Estado desconocido",
    },

    investmentForm: {
        title: "Registrar inversión",
        nameLabel: "Nombre",
        namePlaceholder: "Ej. Fondo de emergencia familiar",
        ratePlaceholder: "10.5",
        viewCreated: "Ver inversión",
        rateLabel: "Rendimiento esperado anual (opcional)",
        rateHint: "Es solo una referencia: no se calcula ni se abona nada automáticamente.",
        rateSuffix: "%",
        nameRequired: "Escribe un nombre.",
        nameTooLong: NAME_TOO_LONG,
        rateInvalid: RATE_INVALID,
        submit: "Registrar inversión",
        created: "Inversión registrada.",
        readOnly: "Solo la administración del hogar puede registrar inversiones.",
        generic: "No se pudo registrar. Inténtalo de nuevo.",
        forbidden: "Tu rol no permite esta acción.",
        discardTitle: "¿Descartar la inversión?",
        discardMessage: "Lo que escribiste no se ha registrado y se perderá.",
        discardConfirm: "Descartar",
        discardCancel: "Seguir editando",
    },

    investmentDetail: {
        notFoundTitle: "No encontramos esta inversión",
        notFoundMessage: "Revisa el enlace o vuelve a la lista de inversiones.",
        noAccessTitle: "No tienes acceso a esta inversión o ya no existe",
        noAccessMessage: "Puede que sea de otro hogar o que ya no esté disponible.",
        goToList: "Ir a Inversiones",
        invested: "Total aportado",
        returns: "Rendimientos",
        expected: "Rendimiento esperado",
        expectedValue: (rate: string) => `${rate} % anual`,
        byMemberTitle: "Aportes por miembro",
        byMemberRegion: "Aportes por miembro",
        byMemberEmpty: "Todavía no hay aportes de ningún miembro.",
        share: (percent: number) => `${String(percent)} %`,
        truncated: "Se muestran los primeros 1,000 aportes: las proporciones son aproximadas.",
        summaryLabel: "Resumen de inversión",
        tabsLabel: "Aportes y rendimientos",
        historyLabel: "Historial de inversión",
        tabContributions: "Aportes",
        tabReturns: "Rendimientos",
        contributionsTotal: (count: number) => plural(count, "aporte", "aportes"),
        returnsTotal: (count: number) => plural(count, "rendimiento", "rendimientos"),
        contributionsEmpty: "Todavía no hay aportes",
        returnsEmpty: "Todavía no hay rendimientos",
        contributionsRegion: "Aportes de la inversión",
        returnsRegion: "Rendimientos de la inversión",
        contributionsPagination: "Paginación de aportes",
        returnsPagination: "Paginación de rendimientos",
        noDescription: "Sin descripción",
        contributedBy: (name: string) => `Aportó ${name}`,
        notice: "Los aportes se descuentan de tu cuenta como un egreso. Los rendimientos son un registro del hogar: no mueven dinero de ninguna cuenta.",
        refreshNote: "Las inversiones no se actualizan solas: usa «Actualizar» para ver cambios de otras personas.",
        actionsTitle: "Acciones",
        gain: "Ganancia",
        loss: "Pérdida",
        noTrend: "Sin rendimientos",
        contribute: {
            open: "Registrar aporte",
            accountLabel: "Cuenta de la que sale",
            amountLabel: "Monto del aporte",
            noAccount: "Necesitas una cuenta para aportar.",
            addAccount: "Agregar una cuenta",
            accountRequired: "Elige la cuenta de la que sale el aporte.",
            get amountRequired() {
                return amountInvalid();
            },
            expense: (amount: string, account: string) => `Se registrará un egreso de ${amount} en ${account}.`,
            confirm: "Confirmar aporte",
            cannot: "Solo los miembros del hogar con permiso de escritura pueden aportar.",
            done: "Aporte registrado.",
            unprocessable: "La cuenta elegida ya no está disponible. Elige otra.",
            accountsError: "No pudimos cargar tus cuentas.",
            insufficient: (account: string, available: string | null) =>
                available === null
                    ? `No hay saldo suficiente en ${account}.`
                    : `No hay saldo suficiente en ${account}: disponible ${available}.`,
            credit: (account: string, available: string | null) =>
                available === null
                    ? `El aporte supera el crédito disponible de ${account}.`
                    : `El aporte supera el crédito disponible de ${account}: ${available}.`,
        },
        returnPanel: {
            open: "Registrar rendimiento",
            senseLabel: "Tipo de rendimiento",
            gain: "Ganancia",
            loss: "Pérdida",
            amountLabel: "Monto",
            descriptionLabel: "Descripción (opcional)",
            get amountRequired() {
                return amountInvalid();
            },
            descriptionTooLong: RETURN_DESCRIPTION_TOO_LONG,
            confirm: "Confirmar rendimiento",
            cannot: "Solo la administración del hogar registra rendimientos.",
            done: "Rendimiento registrado.",
            lossTitle: "Registrar una pérdida",
            lossMessage: (amount: string) => `¿Registrar una pérdida de ${amount}? No se puede deshacer.`,
            lossConfirm: "Registrar pérdida",
        },
        forbidden: "Tu rol no permite esta acción.",
        generic: "No se pudo registrar. Inténtalo de nuevo.",
    },

    unknown: {
        message: (what: string) =>
            `No pudimos confirmar si se registró. Revisa ${what} antes de volver a intentarlo: repetirlo podría registrarlo dos veces.`,
        review: "Revisar",
        loanList: "la lista de préstamos",
        payments: "los abonos",
        investmentList: "la lista de inversiones",
        contributions: "los aportes",
        returns: "los rendimientos",
    },

    blocks: {
        loadError: "No pudimos cargar esta sección.",
    },
} as const;

const AMOUNT_FIELD = {
    required: amountInvalid,
    invalid_type: amountInvalid,
    min_value: amountInvalid,
    max_value: "El monto es demasiado grande.",
} as const;

export const LI_MESSAGES: ValidationMessageSet = {
    fields: {
        amountInCents: { ...AMOUNT_FIELD, invalid_value: amountInvalid },
        description: {
            required: LI_TEXTS.loanForm.descriptionRequired,
            min_length: LI_TEXTS.loanForm.descriptionRequired,
            max_length: DESCRIPTION_TOO_LONG,
        },
        name: {
            required: LI_TEXTS.investmentForm.nameRequired,
            min_length: LI_TEXTS.investmentForm.nameRequired,
            max_length: NAME_TOO_LONG,
        },
        expectedReturn: {
            invalid_type: RATE_INVALID,
            invalid_value: RATE_INVALID,
            min_value: RATE_INVALID,
            max_value: RATE_INVALID,
        },
        accountId: {
            required: LI_TEXTS.investmentDetail.contribute.accountRequired,
            invalid_format: LI_TEXTS.investmentDetail.contribute.accountRequired,
        },
    },
    fieldFallbacks: {
        get amountInCents() {
            return amountInvalid();
        },
        description: LI_TEXTS.loanForm.descriptionRequired,
        name: LI_TEXTS.investmentForm.nameRequired,
        expectedReturn: RATE_INVALID,
        accountId: LI_TEXTS.investmentDetail.contribute.accountRequired,
        lenderId: LI_TEXTS.loanForm.lenderRequired,
        borrowerId: LI_TEXTS.loanForm.borrowerRequired,
    },
};
