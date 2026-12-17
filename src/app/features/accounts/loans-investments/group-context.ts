import { ROLE_ORDER, type AuthService, type GlobalRole } from "@app/core/auth";
import { canManage, type GroupRole, type MemberDirectory } from "@app/core/groups";
import type { GroupContext } from "./loans-investments-model";

export type RoleState = "pending" | "failed" | "ready";

export function canWriteIn(globalRole: GlobalRole | null, groupRole: GroupRole | null): boolean {
    if (globalRole === null) {
        return false;
    }
    if (globalRole === "HOUSEHOLD_ADMIN") {
        return true;
    }
    return ROLE_ORDER[globalRole] >= ROLE_ORDER.MEMBER && (groupRole === "GROUP_ADMIN" || groupRole === "MEMBER");
}

export function roleStateOf(directory: MemberDirectory, groupId: string | null): RoleState {
    const roster = groupId === null ? undefined : directory.rosterOf(groupId);
    if (roster?.status === "ready") {
        return "ready";
    }
    return roster?.status === "failed" ? "failed" : "pending";
}

// El rol en el hogar sale del roster de F8: mientras no llega, quien no es administrador global no puede escribir.
export function contextFor(auth: AuthService, directory: MemberDirectory, groupId: string | null): GroupContext {
    const roster = groupId === null ? undefined : directory.rosterOf(groupId);
    const groupRole = roster?.status === "ready" ? roster.role : null;
    const global = auth.role();
    return {
        me: auth.user()?.id ?? null,
        canWrite: canWriteIn(global, groupRole),
        manager: canManage(global, groupRole),
        member: groupRole !== null,
    };
}

export function isReader(auth: AuthService, directory: MemberDirectory, groupId: string | null): boolean {
    if (auth.role() === "READER") {
        return true;
    }
    const roster = groupId === null ? undefined : directory.rosterOf(groupId);
    return roster?.status === "ready" && roster.role === "READER";
}
