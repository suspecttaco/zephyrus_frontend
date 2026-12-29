import type { APIRequestContext } from "@playwright/test";
import type { RawResponse } from "./accounts";
import { loginViaApi, type TestUser } from "./users";

export type GroupRole = "GROUP_ADMIN" | "MEMBER" | "READER";

export interface SeededGroup {
    id: string;
    name: string;
}

export interface SeededMember {
    userId: string;
    role: GroupRole;
}

export interface GroupsApiSession {
    token: string;
    create(name: string, description?: string): Promise<SeededGroup>;
    invite(groupId: string, role?: "MEMBER" | "READER"): Promise<string>;
    addMember(groupId: string, member: TestUser, role?: GroupRole): Promise<void>;
    members(groupId: string): Promise<SeededMember[]>;
    tryInvite(groupId: string, data: object): Promise<RawResponse>;
    tryUpdate(groupId: string, data: object): Promise<RawResponse>;
    status(groupId: string): Promise<number>;
}

export async function idOf(request: APIRequestContext, user: TestUser): Promise<string> {
    const token = await loginViaApi(request, user);
    const response = await request.get("/api/v1/auth/me", { headers: { Authorization: `Bearer ${token}` } });
    return ((await response.json()) as { id: string }).id;
}

// Devuelve el identificador de quien entra.
export async function acceptInvitation(request: APIRequestContext, user: TestUser, code: string): Promise<string> {
    const headers = { Authorization: `Bearer ${await loginViaApi(request, user)}` };
    const response = await request.post("/api/v1/invitaciones/aceptar", { headers, data: { code } });
    if (response.status() !== 200) {
        throw new Error(`No se pudo preparar el miembro: HTTP ${String(response.status())}`);
    }
    const me = await request.get("/api/v1/auth/me", { headers });
    return ((await me.json()) as { id: string }).id;
}

export async function groupsApi(request: APIRequestContext, user: TestUser): Promise<GroupsApiSession> {
    const token = await loginViaApi(request, user);
    const headers = { Authorization: `Bearer ${token}` };
    const raw = async (response: Awaited<ReturnType<APIRequestContext["post"]>>): Promise<RawResponse> => ({
        status: response.status(),
        body: (await response.json().catch(() => ({}))) as RawResponse["body"],
    });
    const invite = async (groupId: string, role: "MEMBER" | "READER" = "MEMBER") => {
        const response = await request.post(`/api/v1/grupohogares/${groupId}/invitaciones`, {
            headers,
            data: { role },
        });
        if (response.status() !== 201) {
            throw new Error(`No se pudo preparar la invitación: HTTP ${String(response.status())}`);
        }
        return ((await response.json()) as { code: string }).code;
    };
    return {
        token,
        async create(name, description) {
            const response = await request.post("/api/v1/grupohogares", {
                headers,
                data: description === undefined ? { name } : { name, description },
            });
            if (response.status() !== 201) {
                throw new Error(`No se pudo preparar el grupo: HTTP ${String(response.status())}`);
            }
            return (await response.json()) as SeededGroup;
        },
        invite,
        async addMember(groupId, member, role = "MEMBER") {
            const code = await invite(groupId, role === "READER" ? "READER" : "MEMBER");
            const userId = await acceptInvitation(request, member, code);
            if (role === "GROUP_ADMIN") {
                const response = await request.patch(`/api/v1/grupohogares/${groupId}/miembros/${userId}`, {
                    headers,
                    data: { role },
                });
                if (!response.ok()) {
                    throw new Error(`No se pudo preparar el rol: HTTP ${String(response.status())}`);
                }
            }
        },
        async members(groupId) {
            const response = await request.get(`/api/v1/grupohogares/${groupId}/miembros`, { headers });
            return ((await response.json()) as { data: SeededMember[] }).data;
        },
        async tryInvite(groupId, data) {
            return raw(await request.post(`/api/v1/grupohogares/${groupId}/invitaciones`, { headers, data }));
        },
        async tryUpdate(groupId, data) {
            return raw(await request.patch(`/api/v1/grupohogares/${groupId}`, { headers, data }));
        },
        async status(groupId) {
            return (await request.get(`/api/v1/grupohogares/${groupId}`, { headers })).status();
        },
    };
}
