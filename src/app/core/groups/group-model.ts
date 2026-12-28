import type { components } from "@app/core/api";
import { ROLE_ORDER, type GlobalRole } from "@app/core/auth";

export type Group = components["schemas"]["Group"];
export type Member = components["schemas"]["Member"];
export type GroupRole = Member["role"];
export type DirectoryUser = components["schemas"]["User"];

export const GROUP_ROLE_LABELS: Record<GroupRole, string> = {
    GROUP_ADMIN: "Administrador del hogar",
    MEMBER: "Miembro",
    READER: "Lector",
};

export const GROUP_ROLE_OPTIONS: readonly GroupRole[] = ["GROUP_ADMIN", "MEMBER", "READER"];

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SUFFIX_LENGTH = 4;

export function isUuid(value: string | null | undefined): value is string {
    return typeof value === "string" && UUID.test(value);
}

export function suffixId(userId: string): string {
    return userId.slice(-SUFFIX_LENGTH).toLowerCase();
}

export function canCreate(globalRole: GlobalRole | null): boolean {
    return globalRole !== null && ROLE_ORDER[globalRole] >= ROLE_ORDER.MEMBER;
}

export function canWriteInGroup(globalRole: GlobalRole | null, groupRole: GroupRole | null): boolean {
    return canCreate(globalRole) && (groupRole === "GROUP_ADMIN" || groupRole === "MEMBER");
}

export function canManage(globalRole: GlobalRole | null, myRole: GroupRole | null): boolean {
    return canCreate(globalRole) && myRole === "GROUP_ADMIN";
}

export function adminCount(members: readonly Member[]): number {
    return members.filter((member) => member.role === "GROUP_ADMIN").length;
}

export function isLastAdmin(members: readonly Member[], userId: string): boolean {
    const member = members.find((item) => item.userId === userId);
    return member?.role === "GROUP_ADMIN" && adminCount(members) === 1;
}

export interface LeaveVerdict {
    allowed: boolean;
    reason?: "last_admin" | "not_member";
}

export function canLeave(members: readonly Member[], myId: string | null): LeaveVerdict {
    if (myId === null || !members.some((member) => member.userId === myId)) {
        return { allowed: false, reason: "not_member" };
    }
    return isLastAdmin(members, myId) ? { allowed: false, reason: "last_admin" } : { allowed: true };
}

export function roleOptionsFor(members: readonly Member[], member: Member): readonly GroupRole[] {
    return isLastAdmin(members, member.userId) ? ["GROUP_ADMIN"] : GROUP_ROLE_OPTIONS;
}

export function roleOf(members: readonly Member[], userId: string | null): GroupRole | null {
    return members.find((member) => member.userId === userId)?.role ?? null;
}

export function sortByName(groups: readonly Group[]): Group[] {
    return [...groups].sort((a, b) => a.name.localeCompare(b.name, "es-MX"));
}
