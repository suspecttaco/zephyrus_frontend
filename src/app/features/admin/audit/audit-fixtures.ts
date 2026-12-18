import type { AuditEntry, AuditPage } from "./audit-texts";

export const ADMIN_USER = "11111111-1111-4111-8111-111111111101";
export const TARGET_USER = "11111111-1111-4111-8111-111111111103";
export const HOUSEHOLD = "33333333-3333-4333-8333-333333333301";
export const LIST_ID = "77777777-7777-4777-8777-777777777701";

let sequence = 500;

export function entry(patch: Partial<AuditEntry> = {}): AuditEntry {
    sequence -= 1;
    return {
        id: `eeeeeeee-eeee-4eee-8eee-${String(sequence).padStart(12, "0")}`,
        sequence,
        eventId: null,
        action: "user.role_changed",
        entity: "user",
        entityId: TARGET_USER,
        groupId: null,
        actorId: ADMIN_USER,
        ipAddress: "189.203.10.4",
        occurredAt: "2026-12-15T20:00:00.000Z",
        before: null,
        after: null,
        outcome: "success",
        reason: null,
        resource: null,
        subject: null,
        ...patch,
    };
}

export function auditPage(data: AuditEntry[], patch: Partial<Omit<AuditPage, "data">> = {}): AuditPage {
    return { data, page: 1, limit: 20, total: data.length, totalPages: 1, ...patch };
}

export const ROLE_CHANGED = (): AuditEntry =>
    entry({
        eventId: "dddddddd-dddd-4ddd-8ddd-dddddddddd01",
        before: { id: TARGET_USER, role: "MEMBER" },
        after: { id: TARGET_USER, role: "HOUSEHOLD_ADMIN" },
        occurredAt: "2026-12-15T21:00:00.000Z",
    });

export const LIST_CREATED = (): AuditEntry =>
    entry({
        eventId: "dddddddd-dddd-4ddd-8ddd-dddddddddd02",
        action: "shopping_list.created",
        entity: "shopping_list",
        entityId: LIST_ID,
        groupId: HOUSEHOLD,
        after: {
            id: LIST_ID,
            name: "Despensa",
            status: "OPEN",
            priceInCents: 4550,
            createdAt: "2026-12-14T18:30:00.000Z",
        },
        occurredAt: "2026-12-14T18:30:00.000Z",
    });

export const ACCESS_DENIED = (): AuditEntry =>
    entry({
        action: "access.denied",
        entity: "access",
        entityId: null,
        actorId: TARGET_USER,
        outcome: "denied",
        reason: "insufficient_role",
        resource: "PATCH /api/v1/usuarios/:id/rol",
        occurredAt: "2026-12-13T12:00:00.000Z",
    });

export const LOGIN_FAILED = (): AuditEntry =>
    entry({
        action: "auth.login_failed",
        entity: "auth",
        entityId: null,
        actorId: null,
        ipAddress: null,
        outcome: "failure",
        reason: "unknown_subject",
        subject: "9f86d081884c7d65",
        occurredAt: "2026-12-12T08:15:00.000Z",
    });

export function threeEntries(): AuditEntry[] {
    return [ROLE_CHANGED(), ACCESS_DENIED(), LOGIN_FAILED()];
}
