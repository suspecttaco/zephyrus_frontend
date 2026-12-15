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
    addMember(groupId: string, userId: string, role?: GroupRole): Promise<void>;
    members(groupId: string): Promise<SeededMember[]>;
    tryAddMember(groupId: string, data: object): Promise<RawResponse>;
    tryUpdate(groupId: string, data: object): Promise<RawResponse>;
    status(groupId: string): Promise<number>;
}

export async function idOf(request: APIRequestContext, user: TestUser): Promise<string> {
    const token = await loginViaApi(request, user);
    const response = await request.get("/api/v1/auth/me", { headers: { Authorization: `Bearer ${token}` } });
    return ((await response.json()) as { id: string }).id;
}

export async function groupsApi(request: APIRequestContext, user: TestUser): Promise<GroupsApiSession> {
    const token = await loginViaApi(request, user);
    const headers = { Authorization: `Bearer ${token}` };
    const raw = async (response: Awaited<ReturnType<APIRequestContext["post"]>>): Promise<RawResponse> => ({
        status: response.status(),
        body: (await response.json().catch(() => ({}))) as RawResponse["body"],
    });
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
        async addMember(groupId, userId, role = "MEMBER") {
            const response = await request.post(`/api/v1/grupohogares/${groupId}/miembros`, {
                headers,
                data: { userId, role },
            });
            if (response.status() !== 201) {
                throw new Error(`No se pudo preparar el miembro: HTTP ${String(response.status())}`);
            }
        },
        async members(groupId) {
            const response = await request.get(`/api/v1/grupohogares/${groupId}/miembros`, { headers });
            return ((await response.json()) as { data: SeededMember[] }).data;
        },
        async tryAddMember(groupId, data) {
            return raw(await request.post(`/api/v1/grupohogares/${groupId}/miembros`, { headers, data }));
        },
        async tryUpdate(groupId, data) {
            return raw(await request.patch(`/api/v1/grupohogares/${groupId}`, { headers, data }));
        },
        async status(groupId) {
            return (await request.get(`/api/v1/grupohogares/${groupId}`, { headers })).status();
        },
    };
}
