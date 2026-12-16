import { MARIANA_ID } from "../balances/balances-fixtures";
import { ANA_ID, GROUP_ID, LUIS_ID } from "../groups/group-fixtures";
import type { Settlement, SettlementHistoryEntry, SettlementPage, SettlementStatus } from "./settlements-model";

export { MARIANA_ID };

export const SETTLEMENT_ID = "11111111-1111-4111-8111-111111111101";
export const MISSING_SETTLEMENT_ID = "11111111-1111-4111-8111-111111111199";

const STATUS_IDS = {
    CALCULATED_PENDING: "11111111-1111-4111-8111-111111111101",
    NOTIFIED: "11111111-1111-4111-8111-111111111102",
    PAID_UNDER_REVIEW: "11111111-1111-4111-8111-111111111103",
    VERIFIED_SETTLED: "11111111-1111-4111-8111-111111111104",
    CANCELLED: "11111111-1111-4111-8111-111111111105",
} satisfies Record<SettlementStatus, string>;

export function settlementId(status: SettlementStatus): string {
    return STATUS_IDS[status];
}

export function settlement(patch: Partial<Settlement> = {}): Settlement {
    const status = patch.status ?? "CALCULATED_PENDING";
    return {
        id: STATUS_IDS[status],
        groupId: GROUP_ID,
        fromUserId: MARIANA_ID,
        toUserId: ANA_ID,
        amountInCents: 4000,
        status,
        notes: null,
        paidAt: null,
        verifiedAt: null,
        createdAt: "2026-12-01T18:00:00.000Z",
        updatedAt: "2026-12-01T18:00:00.000Z",
        ...patch,
    };
}

export function settlementIn(status: SettlementStatus, patch: Partial<Settlement> = {}): Settlement {
    const paid = status === "PAID_UNDER_REVIEW" || status === "VERIFIED_SETTLED";
    return settlement({
        status,
        paidAt: paid ? "2026-12-03T18:00:00.000Z" : null,
        verifiedAt: status === "VERIFIED_SETTLED" ? "2026-12-04T18:00:00.000Z" : null,
        ...patch,
    });
}

export function oneOfEach(): Settlement[] {
    return (["CALCULATED_PENDING", "NOTIFIED", "PAID_UNDER_REVIEW", "VERIFIED_SETTLED", "CANCELLED"] as const).map(
        (status) => settlementIn(status),
    );
}

export function settlementPage(data: Settlement[], patch: Partial<Omit<SettlementPage, "data">> = {}): SettlementPage {
    return { data, page: 1, limit: 20, total: data.length, totalPages: 1, ...patch };
}

let sequence = 0;

export function entry(
    fromStatus: SettlementHistoryEntry["fromStatus"],
    toStatus: SettlementStatus,
    actorUserId: string,
    at: string,
    notes: string | null = null,
    settlementIdValue: string = SETTLEMENT_ID,
): SettlementHistoryEntry {
    sequence += 1;
    return {
        id: `22222222-2222-4222-8222-${String(sequence).padStart(12, "0")}`,
        settlementId: settlementIdValue,
        fromStatus,
        toStatus,
        actorUserId,
        notes,
        createdAt: at,
    };
}

export const D1 = "2026-12-01T18:00:00.000Z";
export const D2 = "2026-12-02T18:00:00.000Z";
export const D3 = "2026-12-03T18:30:00.000Z";
export const D4 = "2026-12-04T18:45:00.000Z";
export const D5 = "2026-12-05T19:00:00.000Z";

export function createdHistory(): SettlementHistoryEntry[] {
    return [entry(null, "CALCULATED_PENDING", MARIANA_ID, D1)];
}

export function notifiedHistory(): SettlementHistoryEntry[] {
    return [...createdHistory(), entry("CALCULATED_PENDING", "NOTIFIED", ANA_ID, D2)];
}

export function reviewHistory(): SettlementHistoryEntry[] {
    return [...notifiedHistory(), entry("NOTIFIED", "PAID_UNDER_REVIEW", MARIANA_ID, D3, "Transferencia 123")];
}

export function completeHistory(): SettlementHistoryEntry[] {
    return [...reviewHistory(), entry("PAID_UNDER_REVIEW", "VERIFIED_SETTLED", ANA_ID, D4)];
}

export function rejectedHistory(): SettlementHistoryEntry[] {
    return [...reviewHistory(), entry("PAID_UNDER_REVIEW", "CALCULATED_PENDING", ANA_ID, D4, "No llegó el dinero")];
}

export function retriedHistory(): SettlementHistoryEntry[] {
    return [
        ...rejectedHistory(),
        entry("CALCULATED_PENDING", "NOTIFIED", ANA_ID, D5),
        entry("NOTIFIED", "PAID_UNDER_REVIEW", MARIANA_ID, D5, "Segunda transferencia"),
    ];
}

export function instantHistory(): SettlementHistoryEntry[] {
    return [entry(null, "VERIFIED_SETTLED", LUIS_ID, D3)];
}

export function cancelledHistory(): SettlementHistoryEntry[] {
    return [...notifiedHistory(), entry("NOTIFIED", "CANCELLED", ANA_ID, D3, "Ya no se necesita")];
}

export function historyPage(data: SettlementHistoryEntry[]) {
    return { data };
}
