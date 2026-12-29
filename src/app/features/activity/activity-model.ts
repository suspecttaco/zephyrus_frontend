import type { components } from "@app/core/api";
import { formatDate, formatMoney, formatTime } from "@app/shared";
import type { DomainEvent } from "./activity-api.service";
import { ACTIVITY_TEXTS } from "./activity-texts";

export type DomainEventType = components["schemas"]["DomainEventType"];

export type GroupEventType = Extract<
    DomainEventType,
    | `expense.${string}`
    | `participation.${string}`
    | `settlement.${string}`
    | `loan.${string}`
    | `investment.${string}`
    | `shopping_list.${string}`
    | `household_debt.${string}`
>;

interface PhraseContext {
    who: string;
    // Monto con su formato o null cuando el `payload` no trae un entero seguro de centavos.
    money: string | null;
    payload: Record<string, unknown>;
}

type Phrase = (ctx: PhraseContext) => string;

const of = (money: string | null) => (money === null ? "" : ` de ${money}`);
const by = (cents: unknown) =>
    typeof cents === "number" && Number.isSafeInteger(cents) ? ` por ${formatMoney(cents)}` : "";

const TRANSITIONS: Record<string, (who: string) => string> = {
    CALCULATED_PENDING: (who) => `${who} reabrió una liquidación.`,
    NOTIFIED: (who) => `${who} notificó una liquidación.`,
    PAID_UNDER_REVIEW: (who) => `${who} declaró el pago de una liquidación.`,
    VERIFIED_SETTLED: (who) => `${who} verificó una liquidación.`,
    CANCELLED: (who) => `${who} anuló una liquidación.`,
};

export const EVENT_PHRASES: Record<GroupEventType, Phrase> = {
    "expense.created": ({ who, money }) => `${who} registró un gasto${of(money)}.`,
    "expense.updated": ({ who }) => `${who} editó un gasto.`,
    "expense.deleted": ({ who }) => `${who} eliminó un gasto.`,
    "participation.created": ({ who }) => `${who} sumó a alguien a un gasto.`,
    "participation.updated": ({ who }) => `${who} cambió una participación en un gasto.`,
    "participation.deleted": ({ who }) => `${who} quitó una participación de un gasto.`,
    "settlement.created": ({ who, money }) => `${who} creó una liquidación${of(money)}.`,
    "settlement.updated": ({ who }) => `${who} editó una liquidación.`,
    "settlement.deleted": ({ who }) => `${who} eliminó una liquidación.`,
    "settlement.status_changed": ({ who, payload }) => {
        const to = payload["toStatus"];
        const phrase = typeof to === "string" ? TRANSITIONS[to] : undefined;
        return phrase === undefined ? ACTIVITY_TEXTS.fallbackPhrase(who) : phrase(who);
    },
    "settlement.settled": ({ who }) => `${who} saldó una liquidación.`,
    "loan.registered": ({ who, money }) => `${who} registró un préstamo${of(money)}.`,
    "loan.payment_registered": ({ who, money }) => `${who} registró un pago de un préstamo${of(money)}.`,
    "loan.liquidated": ({ who }) => `${who} liquidó un préstamo.`,
    "investment.created": ({ who }) => `${who} registró una inversión.`,
    "investment.contribution_registered": ({ who, money }) =>
        `${who} registró una aportación a una inversión${of(money)}.`,
    "investment.return_registered": ({ who, money }) => `${who} registró un rendimiento de una inversión${of(money)}.`,
    "shopping_list.created": ({ who }) => `${who} creó una lista de compras.`,
    "shopping_list.item_added": ({ who }) => `${who} agregó un artículo a una lista de compras.`,
    "shopping_list.item_purchased": ({ who, payload }) =>
        `${who} marcó un artículo como comprado${by(payload["priceInCents"])}.`,
    "household_debt.created": ({ who, money }) => `${who} registró una deuda del hogar${of(money)}.`,
    "household_debt.collected": ({ who, money }) => `${who} registró un cobro${of(money)} de una deuda del hogar.`,
    "household_debt.settled": ({ who }) => `${who} saldó una deuda del hogar.`,
    "household_debt.cancelled": ({ who }) => `${who} anuló una deuda del hogar.`,
    "household_debt.disputed": ({ who }) => `${who} disputó una deuda del hogar.`,
    "household_debt.dispute_withdrawn": ({ who }) => `${who} retiró la disputa de una deuda del hogar.`,
    "household_debt.dispute_resolved": ({ who }) => `${who} resolvió la disputa de una deuda del hogar.`,
    "household_debt.due_date_changed": ({ who }) => `${who} cambió el vencimiento de una deuda del hogar.`,
};

export const GROUP_EVENT_TYPES = Object.keys(EVENT_PHRASES) as GroupEventType[];

function phraseFor(type: string): Phrase | undefined {
    return Object.hasOwn(EVENT_PHRASES, type) ? (EVENT_PHRASES as Record<string, Phrase>)[type] : undefined;
}

function moneyOf(payload: Record<string, unknown>): string | null {
    const cents = payload["amountInCents"];
    return typeof cents === "number" && Number.isSafeInteger(cents) ? formatMoney(cents) : null;
}

export function describeEvent(event: DomainEvent, nameOf: (userId: string) => string): string {
    const who = nameOf(event.actorId);
    const phrase = phraseFor(event.type);
    return phrase === undefined
        ? ACTIVITY_TEXTS.fallbackPhrase(who)
        : phrase({ who, money: moneyOf(event.payload), payload: event.payload });
}

export interface EventTarget {
    path: string[];
}

export function eventTarget(event: DomainEvent): EventTarget | null {
    const { type, aggregateId, payload } = event;
    if (type === "expense.created" || type === "expense.updated") {
        return { path: ["/gastos-grupo", aggregateId] };
    }
    if (type.startsWith("participation.")) {
        const expenseId = payload["expenseId"];
        return typeof expenseId === "string" && expenseId !== "" ? { path: ["/gastos-grupo", expenseId] } : null;
    }
    if (type.startsWith("settlement.") && type !== "settlement.deleted") {
        return { path: ["/liquidaciones", aggregateId] };
    }
    if (type.startsWith("household_debt.")) {
        return { path: ["/deudas", aggregateId] };
    }
    if (type.startsWith("loan.")) {
        return { path: ["/prestamos", aggregateId] };
    }
    if (type.startsWith("investment.")) {
        return { path: ["/inversiones", aggregateId] };
    }
    if (type.startsWith("shopping_list.")) {
        return { path: ["/listas", aggregateId] };
    }
    return null;
}

export function stampOfEvent(occurredAt: string, now: Date, timeZone: string | undefined): string {
    return `${formatDate(occurredAt, { now, timeZone }, "medium")} · ${formatTime(occurredAt, { timeZone })}`;
}
