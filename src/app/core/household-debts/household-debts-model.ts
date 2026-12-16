import type { components } from "@app/core/api";
import { ROLE_ORDER, type GlobalRole } from "@app/core/auth";
import type { GroupRole } from "@app/core/groups";
import type { BadgeTone } from "@app/shared";

export type HouseholdDebt = components["schemas"]["HouseholdDebt"];
export type HouseholdDebtPage = components["schemas"]["HouseholdDebtPage"];
export type DebtStatus = HouseholdDebt["status"];
export type DebtRole = HouseholdDebt["role"];
export type DisputeResolution = NonNullable<HouseholdDebt["dispute"]>["resolution"];
export type DebtSummary = components["schemas"]["HouseholdDebtSummary"];
export type DebtCollection = components["schemas"]["HouseholdDebtCollection"];
export type DebtCollectionPage = components["schemas"]["HouseholdDebtCollectionPage"];
export type CollectResult = components["schemas"]["HouseholdDebtCollectionResult"];
export type CreateDebtBody = components["schemas"]["CreateHouseholdDebtRequest"];
export type DebtExpense = components["schemas"]["Expense"];
export type DebtExpensePage = components["schemas"]["ExpensePage"];

export interface DebtStatusMeta {
    label: string;
    icon: string;
    tone: BadgeTone;
}

export const DEBT_STATUS_META = {
    ACTIVE: { label: "Activa", icon: "bolt", tone: "info" },
    DISPUTED: { label: "En disputa", icon: "gavel", tone: "warning" },
    SETTLED: { label: "Cobrada", icon: "check_circle", tone: "success" },
    CANCELLED: { label: "Anulada", icon: "block", tone: "neutral" },
} satisfies Record<DebtStatus, DebtStatusMeta>;

export const DISPUTE_LABELS = {
    OPEN: "En disputa",
    WITHDRAWN: "Retirada",
    KEPT: "Resuelta a favor del acreedor",
} satisfies Record<DisputeResolution, string>;

const UNKNOWN_ICON = "help";

export function isKnownStatus(value: string): value is DebtStatus {
    return Object.hasOwn(DEBT_STATUS_META, value);
}

// Un estado que el backend añada después se muestra tal cual, con insignia neutra, sin romper la pantalla.
export function statusMeta(status: string): DebtStatusMeta {
    return isKnownStatus(status) ? DEBT_STATUS_META[status] : { label: status, icon: UNKNOWN_ICON, tone: "neutral" };
}

export function labelOf(status: string): string {
    return statusMeta(status).label;
}

export type DebtAction = "collect" | "cancel" | "dispute" | "withdraw" | "resolve";

export function canWriteDebts(globalRole: GlobalRole | null, groupRole: GroupRole | null): boolean {
    if (globalRole === null) {
        return false;
    }
    if (globalRole === "HOUSEHOLD_ADMIN") {
        return true;
    }
    return ROLE_ORDER[globalRole] >= ROLE_ORDER.MEMBER && (groupRole === "GROUP_ADMIN" || groupRole === "MEMBER");
}

type Side = "creditor" | "debtor";
type DebtView = Pick<HouseholdDebt, "status" | "role" | "collectedInCents" | "dispute">;

interface Rule {
    action: DebtAction;
    by: Side;
    when?: (debt: DebtView) => boolean;
}

const notKept = (debt: DebtView) => debt.dispute?.resolution !== "KEPT";
const noCollections = (debt: DebtView) => debt.collectedInCents === 0;

const ACTION_RULES = {
    ACTIVE: [
        { action: "collect", by: "creditor" },
        { action: "cancel", by: "creditor", when: noCollections },
        { action: "dispute", by: "debtor", when: notKept },
    ],
    DISPUTED: [
        { action: "resolve", by: "creditor" },
        { action: "withdraw", by: "debtor" },
    ],
    SETTLED: [],
    CANCELLED: [],
} satisfies Record<DebtStatus, readonly Rule[]>;

const SIDES = {
    creditor: "creditor",
    manager: "creditor",
    debtor: "debtor",
} satisfies Record<DebtRole, Side>;

function sideOf(role: string): Side | null {
    return Object.hasOwn(SIDES, role) ? SIDES[role as DebtRole] : null;
}

// Un gestor que además es parte conserva su rol de parte: el servidor lo manda en `role`, no se compara con ids.
export function availableActions(debt: DebtView, canWrite: boolean): DebtAction[] {
    const side = sideOf(debt.role);
    if (!canWrite || side === null || !isKnownStatus(debt.status)) {
        return [];
    }
    const rules: readonly Rule[] = ACTION_RULES[debt.status];
    return rules.filter((rule) => rule.by === side && (rule.when?.(debt) ?? true)).map((rule) => rule.action);
}

export function canResolveWithCancel(debt: Pick<HouseholdDebt, "collectedInCents">): boolean {
    return debt.collectedInCents === 0;
}

export function isActingAsManager(debt: Pick<HouseholdDebt, "role">): boolean {
    return debt.role === "manager";
}

export function collectLimit(debt: Pick<HouseholdDebt, "remainingInCents">): number {
    return debt.remainingInCents;
}

export type WaitingHint = "creditor_in_dispute" | "debtor_in_dispute" | "kept_no_dispute" | "has_collections_no_cancel";

export function waitingHint(debt: DebtView, canWrite: boolean): WaitingHint | null {
    const side = sideOf(debt.role);
    if (!canWrite || side === null) {
        return null;
    }
    if (debt.status === "DISPUTED") {
        return side === "creditor" ? "creditor_in_dispute" : "debtor_in_dispute";
    }
    if (debt.status !== "ACTIVE") {
        return null;
    }
    if (side === "debtor") {
        return debt.dispute?.resolution === "KEPT" ? "kept_no_dispute" : null;
    }
    return debt.collectedInCents > 0 ? "has_collections_no_cancel" : null;
}

export interface DebtSnapshot {
    status: string;
    collectedInCents: number;
    resolution: DisputeResolution | null;
}

export function snapshotOf(debt: Pick<HouseholdDebt, "status" | "collectedInCents" | "dispute">): DebtSnapshot {
    return {
        status: debt.status,
        collectedInCents: debt.collectedInCents,
        resolution: debt.dispute?.resolution ?? null,
    };
}

export type Conflict =
    | { kind: "stale"; status: string }
    | { kind: "kept" }
    | { kind: "collections" }
    | { kind: "balance"; remainingInCents: number }
    | { kind: "unknown" };

export interface ConflictContext {
    sentInCents?: number;
    cancelling?: boolean;
}

// El servidor responde 409 sin causa: se infiere por eliminación leyendo lo que el propio objeto recargado ya dice.
export function explainConflict(
    before: DebtSnapshot,
    after: Pick<HouseholdDebt, "status" | "collectedInCents" | "remainingInCents" | "dispute"> | null,
    action: DebtAction,
    context: ConflictContext = {},
): Conflict {
    if (after === null) {
        return { kind: "unknown" };
    }
    if (after.status !== before.status) {
        return { kind: "stale", status: after.status };
    }
    if (action === "collect" && context.sentInCents !== undefined && after.remainingInCents < context.sentInCents) {
        return { kind: "balance", remainingInCents: after.remainingInCents };
    }
    if (action === "dispute" && after.dispute?.resolution === "KEPT") {
        return { kind: "kept" };
    }
    if ((action === "cancel" || (action === "resolve" && context.cancelling === true)) && after.collectedInCents > 0) {
        return { kind: "collections" };
    }
    return { kind: "unknown" };
}

export interface DebtPerson {
    name: string;
    isMe: boolean;
}

export function debtSentence(debtor: DebtPerson, creditor: DebtPerson): string {
    if (debtor.isMe) {
        return `Debes a ${creditor.name}`;
    }
    return creditor.isMe ? `${debtor.name} te debe` : `${debtor.name} debe a ${creditor.name}`;
}

// Quien puede usar un gasto como origen: su pagador, o quien administra el hogar; el servidor decide el resto.
export function canUseExpense(
    expense: Pick<DebtExpense, "paidBy">,
    myId: string | null,
    manager: boolean,
    canWrite: boolean,
): boolean {
    return canWrite && (manager || (myId !== null && expense.paidBy === myId));
}
