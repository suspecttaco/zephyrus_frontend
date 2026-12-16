import { ANA_ID, GROUP_ID, LUIS_ID } from "@app/core/groups/group-fixtures";
import type { DomainEvent, DomainEventPage } from "./activity-api.service";

export const EXPENSE_AGGREGATE = "55555555-5555-4555-8555-555555555501";
export const SETTLEMENT_AGGREGATE = "66666666-6666-4666-8666-666666666601";
export const DEBT_AGGREGATE = "44444444-4444-4444-8444-444444444401";

let sequence = 1000;

export function event(patch: Partial<DomainEvent> = {}): DomainEvent {
    sequence -= 1;
    return {
        id: `ffffffff-ffff-4fff-8fff-${String(sequence).padStart(12, "0")}`,
        sequence,
        type: "expense.created",
        aggregate: "expense",
        aggregateId: EXPENSE_AGGREGATE,
        groupId: GROUP_ID,
        actorId: LUIS_ID,
        occurredAt: "2026-12-05T20:20:00.000Z",
        payload: { amountInCents: 59_900, paidBy: LUIS_ID, participantCount: 2 },
        ...patch,
    };
}

export function eventPage(data: DomainEvent[], patch: Partial<Omit<DomainEventPage, "data">> = {}): DomainEventPage {
    return { data, page: 1, limit: 20, total: data.length, totalPages: 1, ...patch };
}

export function threeEvents(): DomainEvent[] {
    return [
        event({
            type: "household_debt.collected",
            aggregate: "household_debt",
            aggregateId: DEBT_AGGREGATE,
            actorId: ANA_ID,
            occurredAt: "2026-12-15T20:00:00.000Z",
            payload: { amountInCents: 20_000 },
        }),
        event({
            type: "settlement.status_changed",
            aggregate: "settlement",
            aggregateId: SETTLEMENT_AGGREGATE,
            occurredAt: "2026-12-10T20:00:00.000Z",
            payload: { fromStatus: "PAID_UNDER_REVIEW", toStatus: "VERIFIED_SETTLED", historyEntryId: "x" },
        }),
        event({}),
    ];
}
