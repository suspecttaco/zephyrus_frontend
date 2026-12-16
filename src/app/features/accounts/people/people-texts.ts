import type { ValidationMessageSet } from "@app/core/api";

function plural(count: number, one: string, many: string): string {
    return count === 1 ? `1 ${one}` : `${String(count)} ${many}`;
}

const NAME_LIMIT = 100;
const EMAIL_LIMIT = 254;
const CONCEPT_LIMIT = 200;
const DESCRIPTION_LIMIT = 1000;
const NOTE_LIMIT = 500;

export const PEOPLE_LIMITS = {
    name: NAME_LIMIT,
    email: EMAIL_LIMIT,
    concept: CONCEPT_LIMIT,
    description: DESCRIPTION_LIMIT,
    note: NOTE_LIMIT,
    search: 100,
} as const;

const AMOUNT_INVALID = "Escribe un monto mayor a cero.";
const UNKNOWN_SAVE = "No pudimos confirmar si se guardó. Revisa tu lista antes de volver a intentarlo.";
const UNKNOWN_REGISTER =
    "No pudimos confirmar si se registró. Puedes volver a intentarlo: si ya se había registrado, no se duplicará.";

export const PEOPLE_TEXTS = {
    routeTitles: {
        list: "Personas · Zephyrus",
        newPerson: "Agregar persona · Zephyrus",
        debts: "Deudas por cobrar · Zephyrus",
        newDebt: "Registrar deuda · Zephyrus",
        debtDetail: "Deuda por cobrar · Zephyrus",
        person: "Persona · Zephyrus",
        editPerson: "Editar persona · Zephyrus",
    },

    title: "Personas",
    help: "Tu agenda de personas a quienes les prestas o les haces compras por encargo, con lo que te deben.",
    debtsTitle: "Deudas por cobrar",
    debtsHelp: "Lo que te deben las personas registradas, con sus cobros.",
    contactsNote:
        "Las personas registradas no son usuarios de Zephyrus: no tienen acceso, no reciben avisos y no aparecen en tus grupos ni en tus balances.",
    readOnlyNote: "Tu rol es de solo lectura: puedes consultar, no registrar ni cambiar personas ni deudas.",
    readOnlyPersonForm: "Tu rol es de solo lectura: no puedes registrar ni cambiar personas.",
    readOnlyDebtForm: "Tu rol es de solo lectura: no puedes registrar deudas.",
    refresh: "Actualizar",
    addPerson: "Agregar persona",
    registerDebt: "Registrar deuda",
    tabsLabel: "Secciones de personas",
    tabPeople: "Personas",
    tabDebts: "Deudas por cobrar",
    working: "Procesando…",
    forbidden: "Tu rol no permite esta acción.",

    summary: {
        title: "Total por cobrar a terceros",
        region: "Resumen de lo que te deben",
        openDebts: (count: number) => plural(count, "deuda abierta", "deudas abiertas"),
        dueNow: (amount: string) => `Exigible ahora ${amount}`,
        dueNowHelp:
            "Las compras a meses solo se pueden cobrar por las cuotas que la tarjeta ya cargó o que adelantaste.",
        nothing: "No tienes nada por cobrar",
        failed: "No pudimos cargar el resumen.",
    },

    list: {
        title: "Tus personas",
        stateLabel: "Estado de las personas",
        active: "Activas",
        archived: "Archivadas",
        searchLabel: "Buscar",
        searchHint: "Por nombre o correo.",
        archivedBadge: "Archivada",
        upToDate: "Al día",
        receivable: "Por cobrar",
        debtsCount: (count: number) => plural(count, "deuda", "deudas"),
        viewDebts: "Ver deudas",
        viewDebtsOf: (name: string) => `Ver deudas de ${name}`,
        registerDebtFor: (name: string) => `Registrar deuda a ${name}`,
        restore: "Restaurar",
        restoreOf: (name: string) => `Restaurar a ${name}`,
        region: "Personas registradas",
        pagination: "Paginación de personas",
        emptyTitle: "Todavía no registras personas",
        emptyMessage: "Agrega a quien te debe o a quien le prestas para llevar el control de lo que te debe.",
        emptySearchTitle: "No hay personas con ese nombre o correo",
        emptySearchMessage: "Prueba con otra búsqueda.",
        clearSearch: "Quitar búsqueda",
        emptyArchivedTitle: "No tienes personas archivadas",
        emptyArchivedMessage: "Las personas que archives aparecerán aquí.",
    },

    person: {
        addTitle: "Agregar persona",
        editTitle: "Editar persona",
        addSubtitle: "Registra a quien te debe o a quien le prestas.",
        nameLabel: "Nombre",
        emailLabel: "Correo electrónico (opcional)",
        emailNote: "El correo sirve solo para reconocer a la persona: no se le envía nada.",
        save: "Guardar",
        saving: "Guardando…",
        cancel: "Cancelar",
        noChanges: "Cambia al menos un dato.",
        emailLocked: "El correo no se puede cambiar mientras la persona tenga deudas abiertas. El nombre sí.",
        archivedNoEdit: "Una persona archivada no se puede editar. Restáurala primero.",
        created: "Persona agregada.",
        saved: "Cambios guardados.",
        nameRequired: "Escribe el nombre de la persona.",
        nameTooLong: `El nombre admite hasta ${String(NAME_LIMIT)} caracteres.`,
        emailInvalid: "Escribe un correo electrónico válido.",
        emailTooLong: `El correo admite hasta ${String(EMAIL_LIMIT)} caracteres.`,
        conflictCreate:
            "Ya tienes una persona con ese nombre o correo (el correo también cuenta entre las archivadas), o llegaste al límite de personas.",
        conflictEdit: "Esta persona cambió: recárgala e inténtalo de nuevo.",
        unknownResult: UNKNOWN_SAVE,
        gone: "Esta persona ya no está disponible.",
        discardTitle: "¿Salir sin guardar?",
        discardMessage: "Lo que escribiste se perderá.",
        discardConfirm: "Salir",
        discardCancel: "Seguir aquí",
        reviewData: "Revisa los datos e inténtalo de nuevo.",
    },

    detail: {
        notFoundTitle: "No encontramos esta persona",
        notFoundMessage: "Puede que ya no exista o que no sea tuya.",
        goToPeople: "Ir a Personas",
        back: "Volver a personas",
        owesTitle: "Lo que te debe",
        owesRegion: "Lo que te debe esta persona",
        byAccount: "Por cuenta",
        concepts: "Conceptos",
        conceptsTruncated: "Se muestran los 50 conceptos de mayor monto.",
        owesNothing: "No te debe nada",
        debtsTitle: "Deudas de esta persona",
        debtsRegion: "Deudas de la persona",
        debtsEmptyTitle: "Todavía no le registras deudas",
        debtsEmptyMessage: "Cuando le registres una deuda aparecerá aquí.",
        debtsPagination: "Paginación de las deudas de la persona",
        edit: "Editar",
        summaryFailed: "No pudimos cargar lo que te debe.",
        debtsFailed: "No pudimos cargar sus deudas.",
        actions: "Acciones de la persona",
    },

    actions: {
        archive: "Archivar",
        archiveTitle: (name: string) => `¿Archivar a ${name}?`,
        archiveMessage: "Dejará de aparecer al registrar deudas. Sus deudas cobradas y anuladas se conservan.",
        archiveBlocked: (count: number) =>
            count === 1
                ? "Tiene 1 deuda abierta: cóbrala o anúlala primero."
                : `Tiene ${String(count)} deudas abiertas: cóbralas o anúlalas primero.`,
        archived: (name: string) => `${name} se archivó.`,
        archiveConflictOpen: (count: number) =>
            count === 1
                ? "No se pudo archivar: tiene 1 deuda abierta. Cóbrala o anúlala primero."
                : `No se pudo archivar: tiene ${String(count)} deudas abiertas. Cóbralas o anúlalas primero.`,
        alreadyArchived: "La persona ya estaba archivada.",
        restore: "Restaurar",
        restored: (name: string) => `${name} volvió a tus personas activas.`,
        restoreConflict:
            "No se pudo restaurar: ya hay una persona activa con ese nombre o correo, o llegaste al límite de 200 personas activas.",
        delete: "Eliminar",
        deleteTitle: (name: string) => `¿Eliminar a ${name}?`,
        deleteMessage: "No se puede deshacer.",
        deleted: "Persona eliminada.",
        history: "Tiene historial de deudas: archívala en lugar de eliminarla.",
        deleteConflict: "Esta persona tiene deudas registradas y no se puede eliminar: archívala.",
        gone: "Esta persona ya no existe.",
        cancel: "Cancelar",
        working: "Procesando…",
    },

    debts: {
        listTitle: "Lista de deudas",
        stateLabel: "Estado de las deudas",
        states: { activas: "Activas", cobradas: "Cobradas", anuladas: "Anuladas", todas: "Todas" },
        personLabel: "Persona",
        allPeople: "Todas",
        region: "Deudas por cobrar",
        pagination: "Paginación de deudas",
        emptyTitle: "Todavía no tienes deudas por cobrar",
        emptyMessage: "Registra lo que te deben para llevar el control de los cobros.",
        emptyFilteredTitle: (state: string) => `No hay deudas ${state} con estos filtros`,
        emptyFilteredMessage: "Prueba con otro estado u otra persona.",
        clearFilters: "Quitar filtros",
        personGone: "Esa persona ya no existe",
        collectedOf: (collected: string, total: string) => `Cobrado ${collected} de ${total}`,
        progress: "Avance del cobro",
        dueNow: (amount: string) => `Exigible ahora ${amount}`,
        cancelledLabel: "Anulada",
        purchaseCancelled: "Anulada por cancelación de la compra",
        failed: "No pudimos cargar las deudas.",
    },

    origin: {
        MOVEMENT: "Gasto",
        INSTALLMENT_PURCHASE: "Compra a meses",
        CASH_LOAN: "Préstamo en efectivo",
        sentence: {
            CASH_LOAN: (account: string) => `Préstamo en efectivo desde ${account}`,
            MOVEMENT: (account: string) => `Gasto registrado en ${account}`,
            INSTALLMENT_PURCHASE: (account: string) => `Compra a meses en ${account}`,
        },
        short: {
            CASH_LOAN: "Préstamo en efectivo",
            MOVEMENT: (account: string) => `Gasto en ${account}`,
            INSTALLMENT_PURCHASE: (account: string) => `Compra a meses en ${account}`,
        },
    },

    cancel: {
        CREDITOR: "Anulaste esta deuda. El gasto o préstamo registrado sigue en tu cuenta.",
        PURCHASE_CANCELLED: (collected: string) =>
            `Se anuló porque se canceló la compra a meses. Habías cobrado ${collected}.`,
    },

    form: {
        title: "Registrar deuda",
        subtitle: "Lo que una persona registrada te debe. Tú siempre eres quien cobra.",
        personLabel: "Persona",
        personPlaceholder: "Elige a la persona",
        addPersonLink: "¿No está en la lista? Agrégala",
        originLabel: "Origen",
        origins: {
            gasto: {
                label: "Gasto nuevo",
                help: "Registra un gasto tuyo y lo que debe esta persona de él.",
                icon: "receipt_long",
            },
            movimiento: {
                label: "Movimiento existente",
                help: "Liga la deuda a un egreso que ya registraste.",
                icon: "swap_horiz",
            },
            compra: {
                label: "Compra a meses",
                help: "Liga la deuda a una compra a meses sin intereses.",
                icon: "credit_card",
            },
            prestamo: {
                label: "Préstamo en efectivo",
                help: "Le prestaste dinero: sale de una cuenta de débito o efectivo.",
                icon: "request_quote",
            },
        },
        conceptLabel: "Concepto",
        amountLabel: "Monto de la deuda",
        amountHint: "Lo que te debe esta persona.",
        spentLabel: "Monto del gasto",
        descriptionLabel: "Descripción del gasto",
        categoryLabel: "Categoría",
        categoryNone: "Sin categoría",
        dateLabel: "Fecha",
        expenseAccountLabel: "Cuenta del gasto",
        loanAccountLabel: "Cuenta de la que sale",
        loanAccountHelp: "Los préstamos salen de una cuenta de débito o efectivo.",
        noCollectionAccountTitle: "Para cobrar una deuda necesitas al menos una cuenta de débito o de efectivo.",
        addAccount: "Agregar una cuenta",
        expenseNote: (amount: string, account: string) =>
            `Se registrará un egreso de ${amount} en ${account}. Mientras exista la deuda, ese movimiento no se podrá eliminar.`,
        loanNote: (amount: string, account: string) =>
            `Se registrará un egreso de ${amount} en ${account}. Un préstamo no se anula: se cobra.`,
        movementNote:
            "Mientras exista la deuda, este movimiento no se podrá eliminar y solo podrás reducir su monto hasta lo ligado.",
        purchaseNote:
            "Lo que cobres cubre primero las cuotas más antiguas; solo son exigibles las que la tarjeta ya cargó o que adelantes.",
        chosenMovement: "Movimiento elegido",
        chosenPurchase: "Compra elegida",
        alreadyLinked: (count: number) => `Ya tiene ${plural(count, "deuda", "deudas")} por cobrar`,
        change: "Cambiar",
        choose: "Elegir",
        movementPickerTitle: "Elige el egreso",
        movementPickerRegion: "Egresos disponibles",
        movementPickerPagination: "Paginación de egresos",
        movementPickerEmptyTitle: "No tienes egresos registrados",
        movementPickerEmptyMessage: "Registra un gasto o crea la deuda con «Gasto nuevo».",
        movementPickerFailed: "No pudimos cargar tus egresos.",
        cashLoanRow: "Es un préstamo en efectivo",
        movementRequired: "Elige el movimiento al que se liga la deuda.",
        purchasePickerTitle: "Elige la compra",
        purchaseCardLabel: "Tarjeta de la compra",
        purchaseListRegion: "Compras a meses activas",
        purchasePickerPagination: "Paginación de compras",
        purchaseNoCards: "No tienes tarjetas con compras a meses.",
        purchasePickerEmptyTitle: "Esta tarjeta no tiene compras activas",
        purchasePickerEmptyMessage: "Solo se ofrecen compras activas con cuotas restantes.",
        purchasePickerFailed: "No pudimos cargar las compras.",
        purchaseProgress: (paid: number, total: number) => `${String(paid)} de ${String(total)} cuotas cubiertas`,
        purchaseRequired: "Elige la compra a la que se liga la deuda.",
        personRequired: "Elige a la persona.",
        accountRequired: "Elige la cuenta.",
        conceptRequired: "Escribe el concepto de la deuda.",
        conceptTooLong: `El concepto admite hasta ${String(CONCEPT_LIMIT)} caracteres.`,
        amountInvalid: AMOUNT_INVALID,
        spentInvalid: "Escribe el monto del gasto.",
        overSpent: "La deuda no puede superar el monto del gasto.",
        descriptionRequired: "Escribe la descripción del gasto.",
        descriptionTooLong: `La descripción admite hasta ${String(DESCRIPTION_LIMIT)} caracteres.`,
        dateInvalid: "Elige una fecha válida.",
        submit: "Registrar deuda",
        submitting: "Registrando…",
        cancel: "Cancelar",
        created: "Deuda registrada.",
        unknownResult: UNKNOWN_REGISTER,
        discardTitle: "¿Salir sin registrar la deuda?",
        discardMessage: "Lo que escribiste se perderá.",
        discardConfirm: "Salir",
        discardCancel: "Seguir aquí",
        gone: "Alguno de los datos elegidos ya no existe. Vuelve a elegirlos.",
        archivedPerson: "Esa persona está archivada: restáurala para registrarle deudas.",
        conflictNewOrLoan: "Se alcanzó el límite de 500 deudas abiertas.",
        conflictMovement:
            "No se pudo registrar: el monto supera lo que queda libre del movimiento, o llegaste al límite de deudas abiertas.",
        conflictPurchase:
            "No se pudo registrar: esa persona ya tiene una deuda por esta compra, la compra ya no está activa, el monto supera el total de la compra o llegaste al límite de deudas abiertas.",
        unprocessableNewExpense:
            "Revisa los datos: la deuda supera el gasto o no tienes una cuenta de débito o efectivo donde cobrar.",
        unprocessableMovement:
            "Ese movimiento no se puede ligar: debe ser un egreso que no sea un préstamo ni una compra a meses.",
        unprocessableLoan: "Un préstamo sale de una cuenta de débito o efectivo y necesitas una donde cobrarlo.",
        unprocessablePurchase: "Necesitas una cuenta de débito o efectivo donde cobrar.",
        insufficientField: "El monto es mayor que el saldo disponible.",
        creditField: "El monto es mayor que el crédito disponible.",
        insufficientFunds: (account: string, available: string | null) =>
            available === null
                ? `No hay saldo suficiente en ${account}.`
                : `No hay saldo suficiente en ${account}: disponible ${available}.`,
        creditExceeded: (account: string, available: string | null) =>
            available === null
                ? `La compra supera el crédito disponible de ${account}.`
                : `La compra supera el crédito disponible de ${account}: ${available}.`,
        loadFailed: "No pudimos cargar los datos del formulario.",
        noPeopleTitle: "Primero agrega a una persona",
        noPeopleMessage: "Para registrar una deuda necesitas al menos una persona activa.",
    },

    debt: {
        notFoundTitle: "No encontramos esta deuda",
        notFoundMessage: "Puede que ya no exista o que no sea tuya.",
        goToDebts: "Ir a Deudas por cobrar",
        back: "Volver a deudas",
        progressLabel: "Avance del cobro",
        collectedOf: (collected: string, total: string) => `Cobrado ${collected} de ${total}`,
        pending: (amount: string) => `Pendiente ${amount}`,
        settled: "Cobrada por completo",
        dueNow: (amount: string) => `Exigible ahora ${amount}`,
        date: (date: string) => `Fecha: ${date}`,
        createdOn: (date: string) => `Registrada el ${date}`,
        viewAccount: "Ver la cuenta",
        installmentsTitle: "Cuotas",
        installmentsRegion: "Cuotas de la compra",
        installmentNumber: "Cuota",
        installmentAmount: "Monto",
        installmentCollected: "Cobrado",
        installmentState: "Estado",
        due: "Exigible",
        notDue: "Aún no exigible",
        linkedNote:
            "El movimiento de este gasto está protegido mientras exista la deuda: no se puede eliminar y solo puedes reducir su monto hasta lo ligado. Un préstamo en efectivo solo admite cambiar la descripción, y un cobro no se puede editar ni eliminar.",
        actionsTitle: "Acciones",
        cancelBlockedCollected: "Una deuda con cobros no se puede anular.",
        cancelBlockedLoan: "Un préstamo en efectivo no se anula: se cobra.",
        cancel: "Anular deuda",
        cancelTitle: (person: string) => `¿Anular esta deuda de ${person}?`,
        cancelMessage: "El gasto registrado se queda en tu cuenta; solo dejas de cobrarlo. No se puede deshacer.",
        cancelConfirm: "Anular deuda",
        cancelBack: "Volver",
        cancelled: "Deuda anulada.",
        cancelChanged: (state: string) => `Esta deuda ya cambió a ${state}.`,
        cancelCollected: "Una deuda con cobros no se puede anular.",
        cancelGeneric: "La acción ya no es posible en este estado.",
        gone: "Esta deuda ya no está disponible.",
        failed: "No pudimos cargar la deuda.",
        unknownAction: "No pudimos confirmar si se anuló. Revisamos de nuevo la deuda.",
    },

    collections: {
        title: "Cobros",
        region: "Cobros de la deuda",
        pagination: "Paginación de cobros",
        emptyTitle: "Todavía no hay cobros",
        emptyMessage: "Los cobros que registres aparecerán aquí.",
        failed: "No pudimos cargar los cobros.",
        otherAccount: "Otra cuenta",
        intoAccount: (account: string) => `Entró a ${account}`,
        note: (text: string) => `Nota: ${text}`,
    },

    collect: {
        open: "Registrar cobro",
        title: "Registrar cobro",
        amountLabel: "Monto del cobro",
        all: (amount: string) => `Cobrar todo (${amount})`,
        due: (amount: string) => `Cobrar lo exigible (${amount})`,
        accountLabel: "Cuenta donde entra",
        noteLabel: "Nota (opcional)",
        noteHint: "Hasta 500 caracteres.",
        noteTooLong: `La nota admite hasta ${String(NOTE_LIMIT)} caracteres.`,
        ingress: (amount: string, account: string) => `Se registrará un ingreso de ${amount} en ${account}.`,
        confirm: "Confirmar",
        back: "Volver",
        noAccount: "Para registrar un cobro necesitas una cuenta de débito o de efectivo.",
        addAccount: "Agregar una cuenta",
        amountRequired: AMOUNT_INVALID,
        overRemaining: (remaining: string) => `El cobro no puede superar lo pendiente: ${remaining}.`,
        accountRequired: "Elige la cuenta donde entra el dinero.",
        done: (remaining: string) => `Cobro registrado. Quedan ${remaining}.`,
        settled: "Deuda cobrada por completo.",
        unknownResult: UNKNOWN_REGISTER,
        changed: (state: string) => `Esta deuda ya cambió a ${state}.`,
        balance: (remaining: string) => `El saldo pendiente cambió: ahora quedan ${remaining}.`,
        generic: "No se pudo registrar el cobro: la deuda ya no admite más cobros.",
        unprocessable: "El cobro debe entrar a una cuenta de débito o de efectivo.",
        gone: "Esta deuda ya no está disponible.",
    },
} as const;

export const PEOPLE_MESSAGES: ValidationMessageSet = {
    fields: {
        name: {
            required: PEOPLE_TEXTS.person.nameRequired,
            min_length: PEOPLE_TEXTS.person.nameRequired,
            max_length: PEOPLE_TEXTS.person.nameTooLong,
        },
        email: {
            email: PEOPLE_TEXTS.person.emailInvalid,
            invalid_format: PEOPLE_TEXTS.person.emailInvalid,
            max_length: PEOPLE_TEXTS.person.emailTooLong,
        },
        concept: {
            required: PEOPLE_TEXTS.form.conceptRequired,
            min_length: PEOPLE_TEXTS.form.conceptRequired,
            max_length: PEOPLE_TEXTS.form.conceptTooLong,
        },
        amountInCents: {
            required: AMOUNT_INVALID,
            invalid_type: AMOUNT_INVALID,
            min_value: AMOUNT_INVALID,
            max_value: "El monto es demasiado grande.",
        },
        "source.description": {
            required: PEOPLE_TEXTS.form.descriptionRequired,
            min_length: PEOPLE_TEXTS.form.descriptionRequired,
            max_length: PEOPLE_TEXTS.form.descriptionTooLong,
        },
        "source.spentInCents": {
            required: PEOPLE_TEXTS.form.spentInvalid,
            invalid_type: PEOPLE_TEXTS.form.spentInvalid,
            min_value: PEOPLE_TEXTS.form.spentInvalid,
            max_value: "El monto es demasiado grande.",
        },
        note: { max_length: PEOPLE_TEXTS.collect.noteTooLong },
    },
};
