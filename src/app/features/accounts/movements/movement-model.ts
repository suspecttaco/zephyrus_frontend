import {
    ApiError,
    availableInCentsOf,
    describeApiError,
    isFundsErrorCode,
    type components,
    isLimitRejection,
} from "@app/core/api";
import { centsToInput, civilNoonIso, formatMoney, parseMoney, todayCivil } from "@app/shared";
import { postedRangeError } from "../recurring/recurring-model";
import { MOVEMENT_TEXTS } from "./movements-texts";

export type Movement = components["schemas"]["Movement"];
export type MovementPage = components["schemas"]["MovementPage"];
export type GlobalMovement = components["schemas"]["GlobalMovement"];
export type GlobalMovementPage = components["schemas"]["GlobalMovementPage"];
export type MovementTotals = components["schemas"]["MovementTotals"];
export type CreateMovementBody = components["schemas"]["CreateMovementRequest"];
export type UpdateMovementBody = components["schemas"]["UpdateMovementRequest"];
export type MovementType = Movement["type"];
export type MovementCategory = NonNullable<Movement["category"]>;

export const MOVEMENT_TYPES: readonly MovementType[] = ["INCOME", "EXPENSE", "TRANSFER"];
export const MOVEMENT_CATEGORIES: readonly MovementCategory[] = [
    "GROCERIES",
    "RENT",
    "TRANSPORT",
    "UTILITIES",
    "ENTERTAINMENT",
    "OTHER",
];

export const TYPE_LABELS: Record<MovementType, string> = {
    INCOME: MOVEMENT_TEXTS.typeIncome,
    EXPENSE: MOVEMENT_TEXTS.typeExpense,
    TRANSFER: MOVEMENT_TEXTS.typeTransfer,
};

export const CATEGORY_LABELS: Record<MovementCategory, string> = {
    GROCERIES: "Supermercado",
    RENT: "Renta",
    TRANSPORT: "Transporte",
    UTILITIES: "Servicios",
    ENTERTAINMENT: "Entretenimiento",
    OTHER: "Otro",
};

const URL_TYPES: Record<string, MovementType> = {
    INGRESO: "INCOME",
    EGRESO: "EXPENSE",
    TRANSFERENCIA: "TRANSFER",
};

export function typeFromUrl(value: string | null): MovementType | null {
    return value !== null && Object.hasOwn(URL_TYPES, value) ? URL_TYPES[value] : null;
}

export function typeToUrl(type: MovementType): string {
    return Object.keys(URL_TYPES).find((key) => URL_TYPES[key] === type) ?? "";
}

export function categoryFromValue(value: string | null): MovementCategory | null {
    return MOVEMENT_CATEGORIES.find((category) => category === value) ?? null;
}

export type MovementKind = "income" | "expense" | "transfer-out" | "transfer-in";
export type MovementTone = "success" | "error" | "neutral";

export interface MovementView {
    kind: MovementKind;
    sign: "+" | "−";
    tone: MovementTone;
    icon: string;
    title: string;
    subtitle: string | null;
}

export function describeMovement(
    movement: Movement,
    accountId: string,
    names: ReadonlyMap<string, string> | null,
): MovementView {
    const description = movement.description.trim();
    const categoryLabel = movement.category ? CATEGORY_LABELS[movement.category] : null;
    if (movement.type === "TRANSFER") {
        const outgoing = movement.accountId === accountId;
        const otherId = outgoing ? movement.destinationAccountId : movement.accountId;
        const other = (otherId !== null ? names?.get(otherId) : undefined) ?? MOVEMENT_TEXTS.otherAccount;
        const counterpart = outgoing ? MOVEMENT_TEXTS.transferTo(other) : MOVEMENT_TEXTS.transferFrom(other);
        return {
            kind: outgoing ? "transfer-out" : "transfer-in",
            sign: outgoing ? "−" : "+",
            tone: "neutral",
            icon: "swap_horiz",
            title: description === "" ? counterpart : description,
            subtitle: description === "" ? null : counterpart,
        };
    }
    const income = movement.type === "INCOME";
    return {
        kind: income ? "income" : "expense",
        sign: income ? "+" : "−",
        tone: income ? "success" : "error",
        icon: income ? "south_west" : "north_east",
        title: description === "" ? (categoryLabel ?? TYPE_LABELS[movement.type]) : description,
        subtitle: null,
    };
}

export interface GlobalMovementView extends Omit<MovementView, "kind"> {
    kind: "income" | "expense" | "transfer";
    accessible: (amount: string) => string;
}

// En la lista global una transferencia es un solo registro: sin signo ni color de ingreso o egreso.
export function describeGlobalMovement(movement: GlobalMovement): GlobalMovementView {
    const description = movement.description.trim();
    const categoryLabel = movement.category ? CATEGORY_LABELS[movement.category] : null;
    if (movement.type === "TRANSFER") {
        const from = movement.accountName;
        const to = movement.destinationAccountName ?? MOVEMENT_TEXTS.otherAccount;
        return {
            kind: "transfer",
            sign: "−",
            tone: "neutral",
            icon: "swap_horiz",
            title: description === "" ? TYPE_LABELS.TRANSFER : description,
            subtitle: MOVEMENT_TEXTS.transferBetween(from, to),
            accessible: (amount) => MOVEMENT_TEXTS.transferGlobalOf(amount, from, to),
        };
    }
    const income = movement.type === "INCOME";
    return {
        kind: income ? "income" : "expense",
        sign: income ? "+" : "−",
        tone: income ? "success" : "error",
        icon: income ? "south_west" : "north_east",
        title: description === "" ? (categoryLabel ?? TYPE_LABELS[movement.type]) : description,
        subtitle: movement.accountName,
        accessible: income ? MOVEMENT_TEXTS.incomeOf : MOVEMENT_TEXTS.expenseOf,
    };
}

export interface MovementFormValue {
    type: MovementType;
    amount: string;
    description: string;
    originId: string;
    destinationId: string;
    category: string;
    date: string;
    postedDate: string;
}

export function buildCreateBody(
    value: MovementFormValue,
    now: Date,
    timeZone: string | undefined,
    postedVisible = false,
): CreateMovementBody {
    const amountInCents = parseMoney(value.amount);
    if (amountInCents === null) {
        throw new RangeError("buildCreateBody: monto no válido");
    }
    const body: CreateMovementBody = { type: value.type, amountInCents, description: value.description.trim() };
    if (value.type === "TRANSFER") {
        body.destinationAccountId = value.destinationId;
    } else {
        const category = categoryFromValue(value.category);
        if (category) {
            body.category = category;
        }
    }
    if (value.date !== todayCivil(now, timeZone)) {
        body.date = civilNoonIso(value.date, timeZone);
    }
    if (postedVisible && value.postedDate !== "") {
        body.postedDate = value.postedDate;
    }
    return body;
}

export interface ConflictMessage {
    notice: string;
    field: string;
}

export function fundsMessage(error: ApiError, accountName: string | null): ConflictMessage | null {
    if (!isFundsErrorCode(error.code)) {
        return null;
    }
    const credit = error.code === "credit_limit_exceeded";
    const field = credit ? MOVEMENT_TEXTS.creditExceededField : MOVEMENT_TEXTS.insufficientFundsField;
    if (accountName === null) {
        return { notice: describeApiError(error), field };
    }
    const available = availableInCentsOf(error);
    const amount = available === null ? null : formatMoney(available);
    return {
        notice: credit
            ? MOVEMENT_TEXTS.creditExceeded(accountName, amount)
            : MOVEMENT_TEXTS.insufficientFunds(accountName, amount),
        field,
    };
}

export function hiddenFields(type: MovementType, postedVisible = false): readonly string[] {
    const hidden = type === "TRANSFER" ? ["category"] : ["destinationAccountId"];
    return postedVisible ? hidden : [...hidden, "postedDate"];
}

export function toFormValue(movement: Movement, timeZone: string | undefined): MovementFormValue {
    return {
        type: movement.type,
        amount: centsToInput(movement.amountInCents),
        description: movement.description,
        originId: movement.accountId,
        destinationId: movement.destinationAccountId ?? "",
        category: movement.category ?? "",
        date: todayCivil(new Date(movement.date), timeZone),
        postedDate: movement.postedDate?.slice(0, 10) ?? "",
    };
}

export function buildUpdateBody(
    value: MovementFormValue,
    original: Movement,
    timeZone: string | undefined,
    postedVisible = false,
): UpdateMovementBody {
    const amountInCents = parseMoney(value.amount);
    if (amountInCents === null) {
        throw new RangeError("buildUpdateBody: monto no válido");
    }
    const transfer = value.type === "TRANSFER";
    // Un día sin cambios conserva la hora original: reenviarlo a mediodía movería el movimiento dentro del día.
    const unchangedDay = value.date === todayCivil(new Date(original.date), timeZone);
    return {
        type: value.type,
        amountInCents,
        accountId: value.originId,
        description: value.description.trim(),
        date: unchangedDay ? original.date : civilNoonIso(value.date, timeZone),
        category: transfer ? null : (categoryFromValue(value.category) ?? null),
        destinationAccountId: transfer ? value.destinationId : null,
        postedDate: postedVisible ? value.postedDate || null : hiddenPostedDate(value, original),
    };
}

// Sin campo a la vista no se arrastra un asiento que el servidor rechazaría o que era de otra cuenta.
function hiddenPostedDate(value: MovementFormValue, original: Movement): string | null {
    const posted = original.postedDate;
    if (posted === null || value.type === "TRANSFER" || value.originId !== original.accountId) {
        return null;
    }
    return postedRangeError(value.date, posted.slice(0, 10)) === null ? posted : null;
}

export interface MovementEditPolicy {
    canEdit: boolean;
    descriptionOnly: boolean;
    lockAccount: boolean;
    lockTypeToExpense: boolean;
    warnReceivable: boolean;
}

export type DeleteBlockReason = "transfer" | "cash_loan" | "reimbursement" | "receivable";

export interface MovementDeletePolicy {
    canDelete: boolean;
    reason: DeleteBlockReason | null;
}

type PolicyInput = Pick<
    Movement,
    "reimbursement" | "cashLoan" | "receivable" | "recurringPaymentId" | "destinationAccountId"
>;

// Anticipa solo lo que el cliente ve; las compras a plazos y las deudas canceladas no traen marcador y las resuelve el 409.
export function movementEditPolicy(movement: PolicyInput): MovementEditPolicy {
    const linkedDebt = movement.receivable.length > 0;
    return {
        canEdit: movement.reimbursement === null,
        descriptionOnly: movement.cashLoan !== null,
        lockAccount: movement.cashLoan !== null || linkedDebt,
        lockTypeToExpense: movement.recurringPaymentId !== null || linkedDebt,
        warnReceivable: linkedDebt,
    };
}

export function movementDeletePolicy(movement: PolicyInput): MovementDeletePolicy {
    let reason: DeleteBlockReason | null = null;
    if (movement.destinationAccountId !== null) {
        reason = "transfer";
    } else if (movement.cashLoan !== null) {
        reason = "cash_loan";
    } else if (movement.reimbursement !== null) {
        reason = "reimbursement";
    } else if (movement.receivable.length > 0) {
        reason = "receivable";
    }
    return { canDelete: reason === null, reason };
}

export function movementConflictMessage(error: unknown, action: "edit" | "delete"): string | null {
    if (
        !(error instanceof ApiError) ||
        error.status !== 409 ||
        isFundsErrorCode(error.code) ||
        isLimitRejection(error)
    ) {
        return null;
    }
    return action === "edit" ? MOVEMENT_TEXTS.conflictEdit : MOVEMENT_TEXTS.conflictDelete;
}
