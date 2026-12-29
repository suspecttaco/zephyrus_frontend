import { account, creditAccount } from "../account-fixtures";
import {
    accounts,
    ANA_ID,
    archivedContact,
    CARD_ID,
    CASH_ID,
    contact,
    creditorCancelled,
    DEBIT_ID,
    debt,
    emptySummary,
    loanDebt,
    MOVEMENT_ID,
    partialDebt,
    purchaseCancelled,
    purchaseDebt,
    PURCHASE_ID,
    SOFIA_ID,
    settledDebt,
    summary,
    summaryContact,
} from "./people-fixtures";
import {
    archiveAvailability,
    buildContactBody,
    buildContactPatch,
    buildCreateBody,
    canWritePeople,
    cancelAvailability,
    cancelNote,
    CANCEL_REASON_TEXT,
    collectAvailability,
    collectionAccounts,
    collectLimit,
    collectShortcuts,
    contactToForm,
    deleteAvailability,
    explainContactConflict,
    explainDebtConflict,
    isCollectionAccount,
    originSentence,
    originShort,
    PERSONAL_STATUS_META,
    personalStatusMeta,
    preferredCollectionAccount,
    progressOf,
    snapshotOf,
    summaryEntry,
    validateContactForm,
    validateDebtForm,
    type DebtDraft,
    type DebtStatus,
    type CancelReason,
} from "./people-model";

const TODAY = "2026-12-15";
const STATUSES: DebtStatus[] = ["ACTIVE", "SETTLED", "CANCELLED"];
const REASONS: CancelReason[] = ["CREDITOR", "PURCHASE_CANCELLED"];

function draft(patch: Partial<DebtDraft> = {}): DebtDraft {
    return {
        origin: "gasto",
        contactId: SOFIA_ID,
        concept: "  Cena  ",
        amount: "300.00",
        accountId: DEBIT_ID,
        spent: "485.00",
        description: " Cena en el centro ",
        category: "",
        date: "2026-12-15",
        dueDate: "",
        movementId: "",
        purchaseId: "",
        ...patch,
    };
}

describe("tablas exhaustivas", () => {
    it("el estado cubre exactamente los tres valores del esquema y reusa las insignias de core", () => {
        expect(Object.keys(PERSONAL_STATUS_META).sort()).toEqual([...STATUSES].sort());
        expect(PERSONAL_STATUS_META.ACTIVE).toEqual({ label: "Activa", icon: "bolt", tone: "info" });
        expect(PERSONAL_STATUS_META.SETTLED.label).toBe("Cobrada");
        expect(PERSONAL_STATUS_META.CANCELLED.icon).toBe("block");
    });

    it("la causa de anulación cubre los valores del esquema", () => {
        expect(Object.keys(CANCEL_REASON_TEXT).sort()).toEqual([...REASONS].sort());
    });

    it("una etiqueta desconocida se muestra tal cual con insignia neutra", () => {
        expect(personalStatusMeta("PAUSED")).toEqual({ label: "PAUSED", icon: "help", tone: "neutral" });
        expect(personalStatusMeta("SETTLED").tone).toBe("success");
    });
});

describe("permisos y cuentas de cobro", () => {
    it("solo el rol global READER no escribe", () => {
        expect(canWritePeople("READER")).toBe(false);
        expect(canWritePeople("MEMBER")).toBe(true);
        expect(canWritePeople("SYSTEM_ADMIN")).toBe(true);
        expect(canWritePeople(null)).toBe(false);
    });

    it("solo débito y efectivo cobran", () => {
        expect(isCollectionAccount(account())).toBe(true);
        expect(isCollectionAccount(account({ type: "CASH" }))).toBe(true);
        expect(isCollectionAccount(creditAccount())).toBe(false);
        expect(collectionAccounts(accounts()).map((item) => item.id)).toEqual([DEBIT_ID, CASH_ID]);
    });

    it("la cuenta de cobro preferida cubre sus cuatro casos", () => {
        expect(preferredCollectionAccount(accounts(), CASH_ID)).toBe(CASH_ID);
        expect(preferredCollectionAccount(accounts(), CARD_ID)).toBeNull();
        expect(preferredCollectionAccount([account({ id: DEBIT_ID }), creditAccount({ id: CARD_ID })], CARD_ID)).toBe(
            DEBIT_ID,
        );
        expect(preferredCollectionAccount([creditAccount({ id: CARD_ID })], CARD_ID)).toBeNull();
        expect(preferredCollectionAccount([], CARD_ID)).toBeNull();
    });

    it("summaryEntry toma la entrada por contactId", () => {
        expect(summaryEntry(summary(), SOFIA_ID)?.count).toBe(2);
        expect(summaryEntry(summary(), ARCHIVED())).toBeNull();
        expect(summaryEntry(null, SOFIA_ID)).toBeNull();
    });
});

function ARCHIVED(): string {
    return archivedContact().id;
}

describe("disponibilidad de acciones", () => {
    it("archivar se bloquea solo con deudas abiertas", () => {
        expect(archiveAvailability(summaryContact({ count: 2 }))).toEqual({ allowed: false, openDebts: 2 });
        expect(archiveAvailability(null)).toEqual({ allowed: true });
        expect(archiveAvailability(summaryContact({ count: 0 }))).toEqual({ allowed: true });
    });

    it("eliminar depende del total de deudas", () => {
        expect(deleteAvailability(0)).toBe("allowed");
        expect(deleteAvailability(3)).toBe("history");
        expect(deleteAvailability(null)).toBe("unknown");
    });

    const cases: {
        name: string;
        debt: ReturnType<typeof debt>;
        canWrite: boolean;
        expected: ReturnType<typeof cancelAvailability>;
    }[] = [
        { name: "activa sin cobros", debt: debt(), canWrite: true, expected: { allowed: true } },
        {
            name: "activa sin cobros y solo lectura",
            debt: debt(),
            canWrite: false,
            expected: { allowed: false, reason: "read_only" },
        },
        {
            name: "activa con cobros",
            debt: partialDebt(),
            canWrite: true,
            expected: { allowed: false, reason: "collected" },
        },
        { name: "préstamo", debt: loanDebt(), canWrite: true, expected: { allowed: false, reason: "cash_loan" } },
        {
            name: "préstamo con cobros",
            debt: loanDebt({ collectedInCents: 100 }),
            canWrite: true,
            expected: { allowed: false, reason: "cash_loan" },
        },
        { name: "compra sin cobros", debt: purchaseDebt(), canWrite: true, expected: { allowed: true } },
        { name: "cobrada", debt: settledDebt(), canWrite: true, expected: { allowed: false, reason: "status" } },
        { name: "anulada", debt: creditorCancelled(), canWrite: true, expected: { allowed: false, reason: "status" } },
    ];
    it.each(cases)("anular: $name", ({ debt: input, canWrite, expected }) => {
        expect(cancelAvailability(input, canWrite)).toEqual(expected);
    });

    it("cobrar solo se ofrece en una deuda activa con escritura", () => {
        expect(collectAvailability(debt(), true)).toBe(true);
        expect(collectAvailability(debt(), false)).toBe(false);
        expect(collectAvailability(settledDebt(), true)).toBe(false);
        expect(collectAvailability(creditorCancelled(), true)).toBe(false);
    });

    it("el tope y los atajos del cobro salen del pendiente y de lo exigible", () => {
        expect(collectLimit(partialDebt())).toBe(39_000);
        expect(collectShortcuts(debt())).toEqual({ all: 50_000, due: null });
        expect(collectShortcuts(purchaseDebt())).toEqual({ all: 60_000, due: 20_000 });
        expect(collectShortcuts(purchaseDebt({ dueNowInCents: 0 }))).toEqual({ all: 60_000, due: null });
    });
});

describe("avance, frases y notas", () => {
    it("progressOf calcula cobrado, pendiente y fracción", () => {
        expect(progressOf(partialDebt())).toEqual({
            collected: 11_000,
            total: 50_000,
            pending: 39_000,
            fraction: 0.22,
        });
        expect(progressOf(settledDebt())).toMatchObject({ collected: 50_000, pending: null, fraction: 1 });
        expect(progressOf(debt({ amountInCents: 0 })).fraction).toBe(0);
    });

    it("una compra cancelada usa lo cobrado antes y nunca el pendiente engañoso", () => {
        expect(progressOf(purchaseCancelled({ collectedInCents: 0 }))).toEqual({
            collected: 1_000,
            total: 29_000,
            pending: null,
            fraction: 1_000 / 29_000,
        });
    });

    it("originSentence y originShort dicen cuenta y tipo", () => {
        expect(originSentence(loanDebt())).toBe("Préstamo en efectivo desde Efectivo");
        expect(originSentence(debt())).toBe("Gasto registrado en Nómina BBVA");
        expect(originSentence(purchaseDebt())).toBe("Compra a meses en Tarjeta Oro");
        expect(originShort(loanDebt())).toBe("Préstamo en efectivo");
        expect(originShort(debt())).toBe("Gasto en Nómina BBVA");
        expect(originShort(purchaseDebt())).toBe("Compra a meses en Tarjeta Oro");
    });

    it("cancelNote explica la causa y solo en las anuladas", () => {
        expect(cancelNote(creditorCancelled())).toBe(
            "Anulaste esta deuda. El gasto o préstamo registrado sigue en tu cuenta.",
        );
        expect(cancelNote(purchaseCancelled())).toBe(
            "Se anuló porque se canceló la compra a meses. Habías cobrado $10.00.",
        );
        expect(cancelNote(debt())).toBeNull();
        expect(cancelNote(creditorCancelled({ cancelReason: undefined }))).toBeNull();
    });

    it("snapshotOf guarda lo que se veía antes de actuar", () => {
        expect(snapshotOf(partialDebt())).toEqual({
            status: "ACTIVE",
            collectedInCents: 11_000,
            remainingInCents: 39_000,
        });
    });
});

describe("explicación de los 409", () => {
    const before = snapshotOf(debt());

    it("estado cambiado manda sobre lo demás", () => {
        expect(explainDebtConflict(before, settledDebt(), "collect", 100)).toEqual({
            kind: "changed",
            status: "SETTLED",
        });
        expect(explainDebtConflict(before, creditorCancelled(), "cancel")).toEqual({
            kind: "changed",
            status: "CANCELLED",
        });
    });

    it("cobrar con pendiente menor al enviado informa el saldo", () => {
        expect(explainDebtConflict(before, debt({ remainingInCents: 2_000 }), "collect", 5_000)).toEqual({
            kind: "balance",
            remaining: 2_000,
        });
        expect(explainDebtConflict(before, debt(), "collect", 5_000)).toEqual({ kind: "generic" });
    });

    it("anular con cobros lo dice y el resto es genérico", () => {
        expect(explainDebtConflict(before, partialDebt({ id: debt().id }), "cancel")).toEqual({ kind: "collected" });
        expect(explainDebtConflict(before, debt(), "cancel")).toEqual({ kind: "generic" });
        expect(explainDebtConflict(before, null, "cancel")).toEqual({ kind: "generic" });
    });

    it("explainContactConflict deduce la causa por eliminación", () => {
        expect(explainContactConflict("archive", summaryContact({ count: 2 }))).toEqual({
            kind: "open_debts",
            count: 2,
        });
        expect(explainContactConflict("archive", null)).toEqual({ kind: "already_archived" });
        expect(explainContactConflict("restore", null)).toEqual({ kind: "restore" });
        expect(explainContactConflict("delete", null)).toEqual({ kind: "history" });
        expect(explainContactConflict("create", null)).toEqual({ kind: "duplicate" });
        expect(explainContactConflict("edit", null)).toEqual({ kind: "changed" });
    });
});

describe("buildCreateBody", () => {
    it("gasto nuevo sin opcionales: sin category ni date", () => {
        expect(buildCreateBody(draft(), "2026-12-15", "America/Mexico_City")).toEqual({
            contactId: SOFIA_ID,
            concept: "Cena",
            amountInCents: 30_000,
            source: {
                type: "NEW_EXPENSE",
                accountId: DEBIT_ID,
                spentInCents: 48_500,
                description: "Cena en el centro",
            },
        });
    });

    it("gasto nuevo con categoría y fecha distinta de hoy", () => {
        const body = buildCreateBody(
            draft({ category: "GROCERIES", date: "2026-12-10" }),
            "2026-12-15",
            "America/Mexico_City",
        );
        expect(body?.source).toEqual({
            type: "NEW_EXPENSE",
            accountId: DEBIT_ID,
            spentInCents: 48_500,
            category: "GROCERIES",
            description: "Cena en el centro",
            date: "2026-12-10T12:00:00-06:00",
        });
    });

    it("movimiento, compra y préstamo llevan solo su origen", () => {
        expect(
            buildCreateBody(draft({ origin: "movimiento", movementId: MOVEMENT_ID }), "2026-12-15", undefined),
        ).toEqual({
            contactId: SOFIA_ID,
            concept: "Cena",
            amountInCents: 30_000,
            source: { type: "MOVEMENT", movementId: MOVEMENT_ID },
        });
        expect(
            buildCreateBody(draft({ origin: "compra", purchaseId: PURCHASE_ID }), "2026-12-15", undefined)?.source,
        ).toEqual({
            type: "INSTALLMENT_PURCHASE",
            installmentPurchaseId: PURCHASE_ID,
        });
        expect(
            buildCreateBody(draft({ origin: "prestamo", accountId: CASH_ID }), "2026-12-15", undefined)?.source,
        ).toEqual({
            type: "CASH_LOAN",
            accountId: CASH_ID,
        });
        expect(
            buildCreateBody(
                draft({ origin: "prestamo", accountId: CASH_ID, date: "2026-12-01" }),
                "2026-12-15",
                "America/Mexico_City",
            )?.source,
        ).toMatchObject({ type: "CASH_LOAN", date: "2026-12-01T12:00:00-06:00" });
    });

    it("nunca incluye shoppingListId y devuelve null si no hay montos", () => {
        const body = buildCreateBody(draft(), "2026-12-15", undefined);
        expect(JSON.stringify(body)).not.toContain("shoppingListId");
        expect(buildCreateBody(draft({ amount: "" }), "2026-12-15", undefined)).toBeNull();
        expect(buildCreateBody(draft({ spent: "x" }), "2026-12-15", undefined)).toBeNull();
    });
});

describe("validateDebtForm", () => {
    it("una captura completa no tiene errores", () => {
        expect(validateDebtForm(draft(), TODAY)).toEqual({});
    });

    it("la deuda mayor al gasto es un error del gasto", () => {
        expect(validateDebtForm(draft({ amount: "500.00", spent: "485.00" }), TODAY).spent).toBe(
            "La deuda no puede superar el monto del gasto.",
        );
    });

    it("longitudes, monto cero y obligatorios", () => {
        const errors = validateDebtForm(
            draft({ contactId: "", concept: "x".repeat(201), amount: "0", description: "", accountId: "" }),
            TODAY,
        );
        expect(errors.contactId).toBe("Elige al contacto.");
        expect(errors.concept).toBe("El concepto admite hasta 200 caracteres.");
        expect(errors.amount).toBe("Escribe un monto mayor a cero.");
        expect(errors.description).toBe("Escribe la descripción del gasto.");
        expect(errors.accountId).toBe("Elige la cuenta.");
        expect(validateDebtForm(draft({ concept: "  " }), TODAY).concept).toBe("Escribe el concepto de la deuda.");
        expect(validateDebtForm(draft({ description: "d".repeat(1001) }), TODAY).description).toBe(
            "La descripción admite hasta 1000 caracteres.",
        );
    });

    it("movimiento y compra exigen su origen y no piden campos del gasto", () => {
        expect(validateDebtForm(draft({ origin: "movimiento" }), TODAY).movementId).toBe(
            "Elige el movimiento al que se liga la deuda.",
        );
        expect(validateDebtForm(draft({ origin: "compra" }), TODAY).purchaseId).toBe(
            "Elige la compra a la que se liga la deuda.",
        );
        expect(
            validateDebtForm(
                draft({ origin: "movimiento", movementId: MOVEMENT_ID, spent: "", description: "" }),
                TODAY,
            ),
        ).toEqual({});
    });
});

describe("personas: formulario y parche", () => {
    it("valida nombre y correo", () => {
        expect(validateContactForm({ name: "", email: "" }).name).toBe("Escribe el nombre del contacto.");
        expect(validateContactForm({ name: "n".repeat(101), email: "" }).name).toBe(
            "El nombre admite hasta 100 caracteres.",
        );
        expect(validateContactForm({ name: "Ana", email: "ana" }).email).toBe("Escribe un correo electrónico válido.");
        expect(validateContactForm({ name: "Ana", email: `${"a".repeat(250)}@x.com` }).email).toBe(
            "El correo admite hasta 254 caracteres.",
        );
        expect(validateContactForm({ name: "Ana", email: "" })).toEqual({});
    });

    it("el alta no envía un correo vacío", () => {
        expect(buildContactBody({ name: " Ana ", email: " " })).toEqual({ name: "Ana" });
        expect(buildContactBody({ name: "Ana", email: " ana@example.com " })).toEqual({
            name: "Ana",
            email: "ana@example.com",
        });
    });

    it("buildContactPatch envía solo lo que cambió", () => {
        const original = contact();
        expect(buildContactPatch(original, contactToForm(original))).toBeNull();
        expect(buildContactPatch(original, { name: "Sofía R.", email: "sofia@example.com" })).toEqual({
            name: "Sofía R.",
        });
        expect(buildContactPatch(original, { name: original.name, email: "otra@example.com" })).toEqual({
            email: "otra@example.com",
        });
        expect(buildContactPatch(original, { name: original.name, email: " " })).toEqual({ email: null });
        expect(buildContactPatch(contact({ email: null }), { name: "Sofía Ramírez", email: "" })).toBeNull();
        expect(contactToForm(contact({ email: null })).email).toBe("");
    });
});

describe("resumen vacío", () => {
    it("emptySummary no tiene personas", () => {
        expect(summaryEntry(emptySummary(), ANA_ID)).toBeNull();
    });
});

describe("vencimiento en el alta (F68 R14, R15)", () => {
    it("vacío no viaja y con fecha viaja tal cual", () => {
        expect(buildCreateBody(draft(), TODAY, undefined)).not.toHaveProperty("dueDate");
        expect(buildCreateBody(draft({ dueDate: "2027-01-10" }), TODAY, undefined)).toMatchObject({
            dueDate: "2027-01-10",
        });
    });

    it.each(["gasto", "movimiento", "compra", "prestamo"] as const)("el origen %s admite vencimiento", (origin) => {
        const value = draft({ origin, dueDate: TODAY, movementId: MOVEMENT_ID, purchaseId: MOVEMENT_ID });
        expect(validateDebtForm(value, TODAY).dueDate).toBeUndefined();
        expect(buildCreateBody(value, TODAY, undefined)).toMatchObject({ dueDate: TODAY });
    });

    it("una fecha pasada se rechaza y una que no es de calendario también", () => {
        expect(validateDebtForm(draft({ dueDate: "2026-12-14" }), TODAY).dueDate).toBe(
            "La fecha debe ser hoy o posterior.",
        );
        expect(validateDebtForm(draft({ dueDate: "2026-02-31" }), TODAY).dueDate).toBe("Elige una fecha válida.");
        expect(validateDebtForm(draft({ dueDate: "" }), TODAY).dueDate).toBeUndefined();
    });
});
