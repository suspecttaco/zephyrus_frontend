import type { SupportAccount, SupportRequest, SupportRequestPage } from "@app/core/account-support/support-model";
import { ADMIN_ID, MEMBER_ID } from "../users/users-fixtures";

export const REQUEST_ID = "44444444-4444-4444-8444-444444444401";

export function supportRequest(patch: Partial<SupportRequest> = {}): SupportRequest {
    return {
        id: REQUEST_ID,
        kind: "email_change",
        status: "AWAITING_CONFIRMATION",
        reason: "Perdió el acceso a su buzón anterior",
        user: { id: MEMBER_ID, name: "Luis Prueba", email: "luis@example.com" },
        requestedBy: { id: ADMIN_ID, name: "Ana Administradora" },
        newEmail: "nuevo@example.com",
        createdAt: "2026-12-16T15:00:00.000Z",
        expiresAt: "2026-12-18T15:00:00.000Z",
        confirmedAt: null,
        appliesAt: null,
        closedAt: null,
        cancelledBy: null,
        failureReason: null,
        ...patch,
    };
}

export function supportAccount(patch: Partial<SupportAccount> = {}): SupportAccount {
    return {
        id: MEMBER_ID,
        name: "Luis Prueba",
        email: "luis@example.com",
        emailVerified: true,
        hasPassword: true,
        googleLinked: false,
        mailEnabled: true,
        blockedReason: null,
        openRequest: null,
        ...patch,
    };
}

export function supportPage(data: SupportRequest[], patch: Partial<SupportRequestPage> = {}): SupportRequestPage {
    return { data, page: 1, limit: 20, total: data.length, totalPages: 1, ...patch };
}
