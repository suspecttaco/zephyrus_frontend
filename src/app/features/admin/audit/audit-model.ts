import type { BadgeTone } from "@app/shared";
import { formatDate, formatMoney, formatTime } from "@app/shared";
import { ADMIN_TEXTS } from "../admin-texts";
import { isUuid } from "./audit-params";
import { AUDIT_OUTCOME_LABELS, type AuditEntity, type AuditOutcome } from "./audit-texts";

export function actorLabel(actorId: string | null, nameOf: (id: string) => string): string {
    return actorId === null ? ADMIN_TEXTS.audit.anonymous : nameOf(actorId);
}

export const OUTCOME_TONES = {
    success: { tone: "success", icon: "check_circle" },
    failure: { tone: "error", icon: "error" },
    denied: { tone: "error", icon: "block" },
    throttled: { tone: "warning", icon: "hourglass_top" },
    suppressed: { tone: "neutral", icon: "visibility_off" },
} as const satisfies Record<AuditOutcome, { tone: BadgeTone; icon: string }>;

export function outcomeTone(outcome: string): { tone: BadgeTone; icon: string; label: string } {
    if (Object.hasOwn(OUTCOME_TONES, outcome)) {
        const known = outcome as AuditOutcome;
        return { ...OUTCOME_TONES[known], label: AUDIT_OUTCOME_LABELS[known] };
    }
    return { tone: "neutral", icon: "help", label: `«${outcome}»` };
}

const ENTITY_ICONS = {
    expense: "receipt_long",
    participation: "group",
    settlement: "handshake",
    account: "account_balance_wallet",
    movement: "swap_horiz",
    installment_purchase: "credit_card",
    user: "manage_accounts",
    loan: "request_quote",
    investment: "trending_up",
    shopping_list: "shopping_cart",
    contact: "contacts",
    personal_debt: "payments",
    household_debt: "home",
    recurring_payment: "autorenew",
    user_preferences: "tune",
    auth: "login",
    access: "gpp_bad",
    security: "security",
} as const satisfies Record<AuditEntity, string>;

export function entityIcon(entity: string): string {
    return Object.hasOwn(ENTITY_ICONS, entity) ? ENTITY_ICONS[entity as AuditEntity] : "history";
}

export function shortId(id: string): string {
    return id.slice(-4);
}

export function groupLabel(
    groupId: string | null,
    groups: readonly { id: string; name: string }[] | null,
): string | null {
    if (groupId === null) {
        return null;
    }
    return groups?.find((group) => group.id === groupId)?.name ?? ADMIN_TEXTS.detail.otherGroup(shortId(groupId));
}

export interface FieldDiff {
    key: string;
    before: unknown;
    after: unknown;
    changed: boolean;
}

type Snapshot = Record<string, unknown> | null;

export function diffFields(before: Snapshot, after: Snapshot): FieldDiff[] {
    const keys = [...new Set([...Object.keys(before ?? {}), ...Object.keys(after ?? {})])];
    return keys.map((key) => {
        const left = before?.[key];
        const right = after?.[key];
        return {
            key,
            before: left,
            after: right,
            changed: before === null || after === null || JSON.stringify(left) !== JSON.stringify(right),
        };
    });
}

export type FieldValue =
    | { kind: "text"; text: string }
    | { kind: "id"; short: string; full: string }
    | { kind: "json"; text: string; full: string; truncated: boolean };

export interface FormatContext {
    now: Date;
    timeZone: string | undefined;
}

const JSON_LIMIT = 120;
const ISO_DATETIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/;

export function formatFieldValue(key: string, value: unknown, ctx: FormatContext): FieldValue {
    if (value === null || value === undefined) {
        return { kind: "text", text: ADMIN_TEXTS.empty };
    }
    if (typeof value === "boolean") {
        return { kind: "text", text: value ? ADMIN_TEXTS.yes : ADMIN_TEXTS.no };
    }
    if (typeof value === "number") {
        return {
            kind: "text",
            text: key.endsWith("InCents") && Number.isSafeInteger(value) ? formatMoney(value) : String(value),
        };
    }
    if (typeof value === "string") {
        if (isUuid(value)) {
            return { kind: "id", short: shortId(value), full: value };
        }
        if (ISO_DATETIME.test(value) && !Number.isNaN(new Date(value).getTime())) {
            return {
                kind: "text",
                text: `${formatDate(value, ctx, "medium")} · ${formatTime(value, { timeZone: ctx.timeZone })}`,
            };
        }
        return { kind: "text", text: value };
    }
    const full = JSON.stringify(value);
    const truncated = full.length > JSON_LIMIT;
    return { kind: "json", text: truncated ? `${full.slice(0, JSON_LIMIT)}…` : full, full, truncated };
}

export function stampOf(occurredAt: string, now: Date, timeZone: string | undefined): string {
    return `${formatDate(occurredAt, { now, timeZone }, "medium")} · ${formatTime(occurredAt, { timeZone })}`;
}
