import type { Group, GroupRole, Member } from "./group-model";
import type { MemberIdentities } from "./member-identities.service";

export const ANA_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaa1b2";
export const LUIS_ID = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbc3d4";
export const REA_ID = "cccccccc-cccc-4ccc-8ccc-cccccccce5f6";
export const GROUP_ID = "dddddddd-dddd-4ddd-8ddd-dddddddd0001";
export const OTHER_GROUP_ID = "dddddddd-dddd-4ddd-8ddd-dddddddd0002";

export function group(patch: Partial<Group> = {}): Group {
    return {
        id: GROUP_ID,
        name: "Familia Gómez",
        description: "Gastos de la casa",
        createdBy: ANA_ID,
        createdAt: "2026-12-10T12:00:00.000Z",
        updatedAt: "2026-12-10T12:00:00.000Z",
        myRole: "GROUP_ADMIN",
        memberCount: 3,
        ...patch,
    };
}

const PEOPLE: Record<string, string> = {
    [ANA_ID]: "Ana",
    [LUIS_ID]: "Luis",
    [REA_ID]: "Rea",
    "ffffffff-ffff-4fff-8fff-ffffffff7a8b": "Mariana",
    "ffffffff-ffff-4fff-8fff-fffffffff7a8": "Mariana",
};

export function member(userId: string, role: GroupRole, patch: Partial<Member> = {}): Member {
    const name = PEOPLE[userId] ?? "Persona";
    return {
        userId,
        name,
        email: `${name.toLowerCase()}@example.com`,
        deleted: false,
        role,
        joinedAt: "2026-12-10T12:00:00.000Z",
        ...patch,
    };
}

export function trio(): Member[] {
    return [
        member(ANA_ID, "GROUP_ADMIN"),
        member(LUIS_ID, "MEMBER", { joinedAt: "2026-12-11T12:00:00.000Z" }),
        member(REA_ID, "READER", { joinedAt: "2026-12-12T12:00:00.000Z" }),
    ];
}

export function groupPage(groups: Group[], patch: Partial<{ page: number; total: number; totalPages: number }> = {}) {
    return { data: groups, page: 1, limit: 20, total: groups.length, totalPages: 1, ...patch };
}

export function learnNames(identities: MemberIdentities, names: Record<string, string>): void {
    identities.record(
        Object.entries(names).map(([userId, name]) => ({ userId, name, email: `${userId}@example.com` })),
        identities.session(),
    );
}

// Simula que los miembros aún no han enseñado ningún nombre.
export const NO_IDENTITIES = {
    session: () => null,
    record: () => undefined,
    nameOf: () => null,
    emailOf: () => null,
};
