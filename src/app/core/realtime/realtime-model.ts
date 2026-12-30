export type RealtimeStatus = "idle" | "connecting" | "live" | "reconnecting" | "paused";

export const CLOSE = { normal: 1000, shutdown: 1001, slow: 1013, expired: 4401 } as const;

export const REALTIME_LIMITS = {
    readyTimeoutMs: 10_000,
    maxMessageChars: 8192,
    seenRing: 200,
    backoffCapMs: 30_000,
    slowCloseFloorMs: 5000,
} as const;

interface Envelope {
    id: string;
    occurredAt: string;
}

export interface ExpenseCreated extends Envelope {
    type: "expense.created";
    groupId: string;
    data: {
        expenseId: string;
        categoryId: string | null;
        amountInCents: number;
        paidBy: string;
        participantCount: number;
    };
}

export interface BalanceChanged extends Envelope {
    type: "balance.changed";
    groupId: string;
    data: { cause: string };
}

export interface BudgetExceeded extends Envelope {
    type: "budget.exceeded";
    groupId: string;
    data: {
        budgetId: string;
        categoryId: string;
        categoryName?: string;
        limitAmountInCents: number;
        spentAmountInCents: number;
    };
}

export const INSTALLMENT_TYPES = [
    "installment.created",
    "installment.paid",
    "installment.advanced",
    "installment.cancelled",
    "installment.charged",
    "installment.rescheduled",
    "installment.updated",
] as const;

export type InstallmentType = (typeof INSTALLMENT_TYPES)[number];

export interface InstallmentMessage extends Envelope {
    type: InstallmentType;
    groupId: null;
    data: { purchaseId: string; accountId: string; paidInstallments: number | null; totalInstallments: number | null };
}

export type RealtimeMessage = ExpenseCreated | BalanceChanged | BudgetExceeded | InstallmentMessage;

export type ParsedRealtime =
    { kind: "ready"; heartbeatIntervalMs: number } | { kind: "event"; message: RealtimeMessage };

type Dict = Record<string, unknown>;

function isDict(value: unknown): value is Dict {
    return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isText(value: unknown): value is string {
    return typeof value === "string" && value.length > 0;
}

function isInt(value: unknown): value is number {
    return typeof value === "number" && Number.isSafeInteger(value);
}

function isIntOrNull(value: unknown): value is number | null {
    return value === null || isInt(value);
}

function isInstallmentType(value: string): value is InstallmentType {
    return (INSTALLMENT_TYPES as readonly string[]).includes(value);
}

function dataValid(type: string, data: Dict): boolean {
    switch (type) {
        case "expense.created":
            return (
                isText(data["expenseId"]) &&
                (data["categoryId"] === null || isText(data["categoryId"])) &&
                isInt(data["amountInCents"]) &&
                isText(data["paidBy"]) &&
                isInt(data["participantCount"])
            );
        case "balance.changed":
            return isText(data["cause"]);
        case "budget.exceeded":
            return (
                isText(data["budgetId"]) &&
                isText(data["categoryId"]) &&
                (data["categoryName"] === undefined || typeof data["categoryName"] === "string") &&
                isInt(data["limitAmountInCents"]) &&
                isInt(data["spentAmountInCents"])
            );
        default:
            return (
                isText(data["purchaseId"]) &&
                isText(data["accountId"]) &&
                isIntOrNull(data["paidInstallments"]) &&
                isIntOrNull(data["totalInstallments"])
            );
    }
}

// Un mensaje que no se reconoce se descarta en silencio: el servidor puede añadir tipos sin romper a un cliente viejo.
export function parseRealtimeMessage(raw: unknown): ParsedRealtime | null {
    if (typeof raw !== "string" || raw.length > REALTIME_LIMITS.maxMessageChars) {
        return null;
    }
    let value: unknown;
    try {
        value = JSON.parse(raw);
    } catch {
        return null;
    }
    if (!isDict(value) || typeof value["type"] !== "string") {
        return null;
    }
    const { type } = value;
    const data = value["data"];
    if (type === "connection.ready") {
        const interval = isDict(data) ? data["heartbeatIntervalMs"] : undefined;
        return { kind: "ready", heartbeatIntervalMs: isInt(interval) && interval > 0 ? interval : 30_000 };
    }
    const known =
        type === "expense.created" ||
        type === "balance.changed" ||
        type === "budget.exceeded" ||
        isInstallmentType(type);
    if (!known || !isText(value["id"]) || !isText(value["occurredAt"]) || !isDict(data) || !dataValid(type, data)) {
        return null;
    }
    const groupId = value["groupId"];
    const inGroup = !isInstallmentType(type);
    if (inGroup ? !isText(groupId) : groupId !== null) {
        return null;
    }
    return { kind: "event", message: value as unknown as RealtimeMessage };
}

export function isBalanceSignal(message: RealtimeMessage): boolean {
    return message.type === "balance.changed" || message.type === "expense.created";
}

export function isInstallmentMessage(message: RealtimeMessage): message is InstallmentMessage {
    return isInstallmentType(message.type);
}
