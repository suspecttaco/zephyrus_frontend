import type { Page, Route } from "@playwright/test";
import { actAsSystemAdmin } from "./budgets";

export { actAsSystemAdmin };

export type GlobalRole = "SYSTEM_ADMIN" | "MEMBER" | "READER";

export interface SimUser {
    id: string;
    email: string;
    name: string;
    role: GlobalRole;
    createdAt: string;
}

export interface SimAudit {
    id: string;
    sequence: number;
    eventId: string | null;
    action: string;
    entity: string;
    entityId: string | null;
    groupId: string | null;
    actorId: string | null;
    ipAddress: string | null;
    occurredAt: string;
    before: Record<string, unknown> | null;
    after: Record<string, unknown> | null;
    outcome: string;
    reason: string | null;
    resource: string | null;
    subject: string | null;
}

export const TARGET_ID = "11111111-1111-4111-8111-111111111103";
export const OTHER_ID = "11111111-1111-4111-8111-111111111104";
export const LIST_ID = "77777777-7777-4777-8777-777777777701";

export function simUser(patch: Partial<SimUser> = {}): SimUser {
    return {
        id: TARGET_ID,
        email: "luis@example.com",
        name: "Luis Prueba",
        role: "MEMBER",
        createdAt: "2026-12-05T20:20:00.000Z",
        ...patch,
    };
}

// Cuerpos del sondeo del 17 dic contra el backend en memoria: usuarios con los tres roles.
export function threeUsers(me: SimUser): SimUser[] {
    return [
        me,
        simUser(),
        simUser({
            id: OTHER_ID,
            email: "rea@example.com",
            name: "Rea Lectora",
            role: "READER",
            createdAt: "2026-12-01T09:30:00.000Z",
        }),
    ];
}

export function manyUsers(me: SimUser, count: number): SimUser[] {
    const others = Array.from({ length: count - 1 }, (_, index) =>
        simUser({
            id: `22222222-2222-4222-8222-${String(index).padStart(12, "0")}`,
            email: `persona${String(index).padStart(2, "0")}@example.com`,
            name: `Persona ${String(index).padStart(2, "0")}`,
            createdAt: new Date(Date.UTC(2026, 10, 1 + (index % 28), 12)).toISOString(),
        }),
    );
    return [me, ...others];
}

function audit(patch: Partial<SimAudit> & Pick<SimAudit, "sequence">): SimAudit {
    return {
        id: `eeeeeeee-eeee-4eee-8eee-${String(patch.sequence).padStart(12, "0")}`,
        eventId: null,
        action: "user.role_changed",
        entity: "user",
        entityId: TARGET_ID,
        groupId: null,
        actorId: null,
        ipAddress: "189.203.10.4",
        occurredAt: "2026-12-15T21:00:00.000Z",
        before: null,
        after: null,
        outcome: "success",
        reason: null,
        resource: null,
        subject: null,
        ...patch,
    };
}

export function threeAudits(adminId: string): SimAudit[] {
    return [
        audit({
            sequence: 3,
            eventId: "dddddddd-dddd-4ddd-8ddd-dddddddddd01",
            actorId: adminId,
            before: { id: TARGET_ID, role: "MEMBER" },
            after: { id: TARGET_ID, role: "HOUSEHOLD_ADMIN" },
            occurredAt: "2026-12-15T21:00:00.000Z",
        }),
        audit({
            sequence: 2,
            action: "access.denied",
            entity: "access",
            entityId: null,
            actorId: TARGET_ID,
            outcome: "denied",
            reason: "insufficient_role",
            resource: "PATCH /api/v1/usuarios/:id/rol",
            occurredAt: "2026-12-13T12:00:00.000Z",
        }),
        audit({
            sequence: 1,
            action: "auth.login_failed",
            entity: "auth",
            entityId: null,
            ipAddress: null,
            outcome: "failure",
            reason: "unknown_subject",
            subject: "9f86d081884c7d65",
            occurredAt: "2026-12-12T08:15:00.000Z",
        }),
    ];
}

export interface AdminBackend {
    users: SimUser[];
    audits: SimAudit[];
    // Estado con el que responde el siguiente PATCH (por defecto 200) y a quién.
    patchStatus: Partial<Record<string, number>>;
    failList: number | null;
    failAudit: number | null;
    reads: { users: URLSearchParams[]; audit: URLSearchParams[] };
    patches: { id: string; body: unknown }[];
}

export function backend(users: SimUser[], audits: SimAudit[] = []): AdminBackend {
    return {
        users,
        audits,
        patchStatus: {},
        failList: null,
        failAudit: null,
        reads: { users: [], audit: [] },
        patches: [],
    };
}

const CODES: Record<number, string> = {
    400: "invalid_request",
    403: "forbidden",
    404: "not_found",
    409: "conflict",
    429: "too_many_requests",
};

function problem(route: Route, status: number) {
    return route.fulfill({
        status,
        json: { error: { code: CODES[status] ?? "internal_server_error", message: "backend text in english" } },
    });
}

function paginate<T>(items: T[], query: URLSearchParams) {
    const limit = Number(query.get("limit") ?? 20);
    const page = Number(query.get("page") ?? 1);
    const totalPages = Math.ceil(items.length / limit);
    return { data: items.slice((page - 1) * limit, page * limit), page, limit, total: items.length, totalPages };
}

export async function mockAdminApi(page: Page, state: AdminBackend): Promise<void> {
    await page.route(/\/api\/v1\/comentarios(\?.*)?$/, async (route) => {
        await route.fulfill({ json: paginate([], new URL(route.request().url()).searchParams) });
    });
    await page.route(/\/api\/v1\/usuarios(\?.*)?$/, async (route) => {
        const query = new URL(route.request().url()).searchParams;
        state.reads.users.push(query);
        if (state.failList !== null) {
            await problem(route, state.failList);
            return;
        }
        const sortBy = query.get("sortBy") ?? "createdAt";
        const sign = (query.get("order") ?? "desc") === "asc" ? 1 : -1;
        const key = (user: SimUser) =>
            sortBy === "name" ? user.name : sortBy === "email" ? user.email : user.createdAt;
        const sorted = [...state.users].sort((a, b) => sign * key(a).localeCompare(key(b)));
        await route.fulfill({ json: paginate(sorted, query) });
    });
    await page.route(/\/api\/v1\/usuarios\/[^/]+\/rol$/, async (route) => {
        const id = route.request().url().split("/").at(-2) ?? "";
        const body = route.request().postDataJSON() as { role: GlobalRole };
        state.patches.push({ id, body });
        const forced = state.patchStatus[id];
        if (forced !== undefined) {
            await problem(route, forced);
            return;
        }
        const user = state.users.find((candidate) => candidate.id === id);
        if (!user) {
            await problem(route, 404);
            return;
        }
        user.role = body.role;
        await route.fulfill({ json: user });
    });
    await page.route(/\/api\/v1\/bitacora(\?.*)?$/, async (route) => {
        const query = new URL(route.request().url()).searchParams;
        state.reads.audit.push(query);
        if (state.failAudit !== null) {
            await problem(route, state.failAudit);
            return;
        }
        const from = query.get("from");
        const to = query.get("to");
        const rows = state.audits.filter(
            (row) =>
                (query.get("actor") === null || row.actorId === query.get("actor")) &&
                (query.get("accion") === null || row.action === query.get("accion")) &&
                (query.get("entidad") === null || row.entity === query.get("entidad")) &&
                (query.get("entidadId") === null || row.entityId === query.get("entidadId")) &&
                (query.get("resultado") === null || row.outcome === query.get("resultado")) &&
                (from === null || new Date(row.occurredAt) >= new Date(from)) &&
                (to === null || new Date(row.occurredAt) < new Date(to)),
        );
        const sign = (query.get("order") ?? "desc") === "asc" ? 1 : -1;
        rows.sort((a, b) => sign * (a.sequence - b.sequence));
        await route.fulfill({ json: paginate(rows, query) });
    });
}

// A mitad de sesión el servidor ya no deja entrar y `/auth/me` devuelve el rol nuevo.
export async function demoteSession(page: Page, state: AdminBackend, role: GlobalRole = "MEMBER"): Promise<void> {
    state.failList = 403;
    state.failAudit = 403;
    await page.route("**/api/v1/auth/me", async (route) => {
        const response = await route.fetch();
        const body = (await response.json()) as { role: string };
        body.role = role;
        await route.fulfill({ response, json: body });
    });
}
