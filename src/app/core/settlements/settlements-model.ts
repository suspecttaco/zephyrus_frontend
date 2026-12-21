import type { components } from "@app/core/api";
import { ROLE_ORDER, type GlobalRole } from "@app/core/auth";
import type { DirectBalance, PlanRow } from "@app/core/balances";
import type { GroupRole } from "@app/core/groups";
import type { BadgeTone } from "@app/shared";

export type Settlement = components["schemas"]["Settlement"];
export type SettlementPage = components["schemas"]["SettlementPage"];
export type SettlementStatus = Settlement["status"];
export type SettlementHistoryEntry = components["schemas"]["SettlementHistoryEntry"];
export type SettleResult = components["schemas"]["SettleDebtResult"];

export interface StatusMeta {
    label: string;
    icon: string;
    tone: BadgeTone;
    step: number;
}

export const STATUS_META = {
    CALCULATED_PENDING: { label: "Calculada", icon: "calculate", tone: "neutral", step: 0 },
    NOTIFIED: { label: "Notificada", icon: "notifications", tone: "info", step: 1 },
    PAID_UNDER_REVIEW: { label: "Pagada en revisión", icon: "hourglass_top", tone: "warning", step: 2 },
    VERIFIED_SETTLED: { label: "Verificada", icon: "verified", tone: "success", step: 3 },
    CANCELLED: { label: "Cancelada", icon: "cancel", tone: "error", step: 4 },
} satisfies Record<SettlementStatus, StatusMeta>;

export const STEPS: readonly SettlementStatus[] = (Object.keys(STATUS_META) as SettlementStatus[]).sort(
    (a, b) => STATUS_META[a].step - STATUS_META[b].step,
);

const UNKNOWN_ICON = "help";

export function isKnownStatus(value: string): value is SettlementStatus {
    return Object.hasOwn(STATUS_META, value);
}

// Un estado que el backend añada después se muestra tal cual, con insignia neutra, sin romper la pantalla.
export function statusMeta(status: string): Omit<StatusMeta, "step"> {
    return isKnownStatus(status) ? STATUS_META[status] : { label: status, icon: UNKNOWN_ICON, tone: "neutral" };
}

export function labelOf(status: string): string {
    return statusMeta(status).label;
}

export type SettlementAction = "notify" | "declare" | "verify" | "reject" | "cancel" | "remove";
export type TransitionAction = Exclude<SettlementAction, "remove">;

export const ACTION_TARGET = {
    notify: "NOTIFIED",
    declare: "PAID_UNDER_REVIEW",
    verify: "VERIFIED_SETTLED",
    reject: "CALCULATED_PENDING",
    cancel: "CANCELLED",
} satisfies Record<TransitionAction, SettlementStatus>;

export const ACTION_SUFFIX = {
    notify: "notificada",
    declare: "pagada_en_revision",
    verify: "verificada_liquidada",
    reject: "calculada_pendiente",
    cancel: "anulada",
} satisfies Record<TransitionAction, string>;

type Party = "creditor" | "debtor";

const ACTION_RULES = {
    CALCULATED_PENDING: [
        { action: "notify", by: "creditor" },
        { action: "cancel", by: "creditor" },
        { action: "remove", by: "debtor" },
    ],
    NOTIFIED: [
        { action: "declare", by: "debtor" },
        { action: "cancel", by: "creditor" },
    ],
    PAID_UNDER_REVIEW: [
        { action: "verify", by: "creditor" },
        { action: "reject", by: "creditor" },
        { action: "cancel", by: "creditor" },
    ],
    VERIFIED_SETTLED: [],
    CANCELLED: [{ action: "remove", by: "debtor" }],
} satisfies Record<SettlementStatus, readonly { action: SettlementAction; by: Party }[]>;

export interface ActionContext {
    me: string | null;
    canWrite: boolean;
    manager: boolean;
}

export function canWriteSettlements(globalRole: GlobalRole | null, groupRole: GroupRole | null): boolean {
    if (globalRole === null) {
        return false;
    }
    if (globalRole === "HOUSEHOLD_ADMIN") {
        return true;
    }
    return ROLE_ORDER[globalRole] >= ROLE_ORDER.MEMBER && (groupRole === "GROUP_ADMIN" || groupRole === "MEMBER");
}

export function availableActions(
    settlement: Pick<Settlement, "status" | "fromUserId" | "toUserId">,
    ctx: ActionContext,
): SettlementAction[] {
    if (!ctx.canWrite || !isKnownStatus(settlement.status)) {
        return [];
    }
    const is = {
        debtor: ctx.manager || (ctx.me !== null && ctx.me === settlement.fromUserId),
        creditor: ctx.manager || (ctx.me !== null && ctx.me === settlement.toUserId),
    } satisfies Record<Party, boolean>;
    const rules: readonly { action: SettlementAction; by: Party }[] = ACTION_RULES[settlement.status];
    return rules.filter((rule) => is[rule.by]).map((rule) => rule.action);
}

export type WaitingHint = "creditor_to_notify" | "debtor_to_declare" | "creditor_to_verify";

export function waitingHint(
    settlement: Pick<Settlement, "status" | "fromUserId" | "toUserId">,
    ctx: ActionContext,
): WaitingHint | null {
    if (!ctx.canWrite || ctx.me === null) {
        return null;
    }
    const actions = availableActions(settlement, ctx);
    const debtor = ctx.me === settlement.fromUserId;
    const creditor = ctx.me === settlement.toUserId;
    if (settlement.status === "CALCULATED_PENDING" && debtor && !actions.includes("notify")) {
        return "creditor_to_notify";
    }
    if (settlement.status === "NOTIFIED" && creditor && !actions.includes("declare")) {
        return "debtor_to_declare";
    }
    if (settlement.status === "PAID_UNDER_REVIEW" && debtor && !actions.includes("verify")) {
        return "creditor_to_verify";
    }
    return null;
}

export function isActingAsManager(
    settlement: Pick<Settlement, "fromUserId" | "toUserId">,
    ctx: ActionContext,
): boolean {
    return ctx.manager && ctx.canWrite && ctx.me !== settlement.fromUserId && ctx.me !== settlement.toUserId;
}

export type PairVerdict = "settle" | "creditor_waits" | "none";

export function pairVerdict(pair: Pick<DirectBalance, "debtorId" | "creditorId">, ctx: ActionContext): PairVerdict {
    if (!ctx.canWrite) {
        return "none";
    }
    if (ctx.manager || (ctx.me !== null && ctx.me === pair.debtorId)) {
        return "settle";
    }
    return ctx.me !== null && ctx.me === pair.creditorId ? "creditor_waits" : "none";
}

export type PlanAction =
    | { kind: "settle"; amountInCents: number; partial: boolean }
    | { kind: "steps" }
    | { kind: "creditor_waits" }
    | { kind: "unknown" }
    | { kind: "none" };

// Solo mira la marca de saldo directo del servidor: ni recalcula montos ni deduce cadenas de pagos.
export function planAction(row: PlanRow, ctx: ActionContext): PlanAction {
    if (row.mark === null) {
        return { kind: "unknown" };
    }
    if (row.mark.kind === "none") {
        return { kind: "steps" };
    }
    const verdict = pairVerdict(row.payment, ctx);
    if (verdict === "creditor_waits") {
        return { kind: "creditor_waits" };
    }
    if (verdict === "none") {
        return { kind: "none" };
    }
    return row.mark.kind === "full"
        ? { kind: "settle", amountInCents: row.payment.amountInCents, partial: false }
        : { kind: "settle", amountInCents: row.mark.directInCents, partial: true };
}

export function directBalanceOf(direct: readonly DirectBalance[], debtorId: string, creditorId: string): number {
    return direct.find((item) => item.debtorId === debtorId && item.creditorId === creditorId)?.amountInCents ?? 0;
}

export interface StepMark {
    at: string;
    actorUserId: string;
}

export interface ReachedSteps {
    current: SettlementStatus;
    reached: ReadonlySet<SettlementStatus>;
    unreached: ReadonlySet<SettlementStatus>;
    marks: ReadonlyMap<SettlementStatus, StepMark>;
    rejected: { note: string | null } | null;
    instant: boolean;
}

export function reachedSteps(
    status: SettlementStatus,
    history: readonly SettlementHistoryEntry[] | null,
): ReachedSteps {
    const entries = history ?? [];
    const marks = new Map<SettlementStatus, StepMark>();
    const visited = new Set<SettlementStatus>(["CALCULATED_PENDING"]);
    for (const entry of entries) {
        marks.set(entry.toStatus, { at: entry.createdAt, actorUserId: entry.actorUserId });
        visited.add(entry.toStatus);
    }
    const instant = entries.some((entry) => entry.fromStatus === null && entry.toStatus === "VERIFIED_SETTLED");
    const last = entries.at(-1);
    const rejected =
        status === "CALCULATED_PENDING" && last?.fromStatus === "PAID_UNDER_REVIEW" && last.toStatus === status
            ? { note: last.notes }
            : null;

    const here = isKnownStatus(status) ? STATUS_META[status].step : -1;
    let reached: Set<SettlementStatus>;
    if (instant) {
        reached = new Set<SettlementStatus>(["VERIFIED_SETTLED"]);
    } else if (status === "CANCELLED") {
        reached = new Set(STEPS.filter((step) => visited.has(step)));
    } else {
        reached = new Set(STEPS.filter((step) => STATUS_META[step].step <= here));
    }
    reached.delete(status);
    const unreached = new Set<SettlementStatus>();
    if (instant || status === "CANCELLED") {
        for (const step of STEPS) {
            if (STATUS_META[step].step < here && !reached.has(step)) {
                unreached.add(step);
            }
        }
    }
    return { current: status, reached, unreached, marks, rejected, instant };
}

export type HistoryKind = "created" | "instant" | "notified" | "declared" | "rejected" | "verified" | "cancelled";

const HISTORY_KINDS = {
    CALCULATED_PENDING: { created: "created", PAID_UNDER_REVIEW: "rejected" },
    NOTIFIED: { CALCULATED_PENDING: "notified" },
    PAID_UNDER_REVIEW: { NOTIFIED: "declared" },
    VERIFIED_SETTLED: { created: "instant", PAID_UNDER_REVIEW: "verified" },
    CANCELLED: { CALCULATED_PENDING: "cancelled", NOTIFIED: "cancelled", PAID_UNDER_REVIEW: "cancelled" },
} satisfies Record<SettlementStatus, Partial<Record<SettlementStatus | "created", HistoryKind>>>;

// null cuando el par de estados es nuevo para esta versión de la interfaz.
export function historyKind(entry: Pick<SettlementHistoryEntry, "fromStatus" | "toStatus">): HistoryKind | null {
    if (!isKnownStatus(entry.toStatus)) {
        return null;
    }
    const table: Partial<Record<string, HistoryKind>> = HISTORY_KINDS[entry.toStatus];
    return table[entry.fromStatus ?? "created"] ?? null;
}

export type Conflict =
    { kind: "stale"; status: SettlementStatus } | { kind: "balance"; availableInCents: number } | { kind: "unknown" };

// El servidor responde 409 sin causa: se infiere por eliminación comparando con lo recargado.
export function explainConflict(
    before: SettlementStatus,
    after: Pick<Settlement, "status"> | null,
    action: SettlementAction,
    directInCents: number | null,
    amountInCents: number,
): Conflict {
    if (after !== null && after.status !== before) {
        return { kind: "stale", status: after.status };
    }
    if (after !== null && action === "verify" && directInCents !== null && directInCents < amountInCents) {
        return { kind: "balance", availableInCents: directInCents };
    }
    return { kind: "unknown" };
}
