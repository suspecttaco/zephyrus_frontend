import type { UserPage, UserRecord } from "./users-model";

export const ADMIN_ID = "11111111-1111-4111-8111-111111111101";
export const MEMBER_ID = "11111111-1111-4111-8111-111111111103";
export const READER_ID = "11111111-1111-4111-8111-111111111104";

export function user(patch: Partial<UserRecord> = {}): UserRecord {
    return {
        id: MEMBER_ID,
        email: "luis@example.com",
        name: "Luis Prueba",
        role: "MEMBER",
        createdAt: "2026-12-05T20:20:00.000Z",
        emailVerified: true,
        ...patch,
    };
}

export function userPage(data: UserRecord[], patch: Partial<Omit<UserPage, "data">> = {}): UserPage {
    return { data, page: 1, limit: 20, total: data.length, totalPages: 1, ...patch };
}

export function threeRoles(): UserRecord[] {
    return [
        user({
            id: ADMIN_ID,
            email: "ana@example.com",
            name: "Ana Administradora",
            role: "HOUSEHOLD_ADMIN",
            createdAt: "2026-12-10T18:00:00.000Z",
            emailVerified: true,
        }),
        user({ id: MEMBER_ID }),
        user({
            id: READER_ID,
            email: "rea@example.com",
            name: "Rea Lectora",
            role: "READER",
            createdAt: "2026-12-01T09:30:00.000Z",
            emailVerified: true,
        }),
    ];
}

export function manyUsers(count: number): UserRecord[] {
    return Array.from({ length: count }, (_, index) =>
        user({
            id: `22222222-2222-4222-8222-${String(index).padStart(12, "0")}`,
            email: `persona${String(index)}@example.com`,
            name: `Persona ${String(index)}`,
        }),
    );
}
