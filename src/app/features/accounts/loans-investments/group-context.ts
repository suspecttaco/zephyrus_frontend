import type { AuthService, GlobalRole } from "@app/core/auth";
import { canManage, canWriteInGroup, type GroupRole, type MemberDirectory } from "@app/core/groups";
import type { GroupContext } from "./loans-investments-model";

export type RoleState = "pending" | "failed" | "ready";

export function canWriteIn(globalRole: GlobalRole | null, groupRole: GroupRole | null): boolean {
    return canWriteInGroup(globalRole, groupRole);
}

export function roleStateOf(directory: MemberDirectory, groupId: string | null): RoleState {
    const roster = groupId === null ? undefined : directory.rosterOf(groupId);
    if (roster?.status === "ready") {
        return "ready";
    }
    return roster?.status === "failed" ? "failed" : "pending";
}

// El rol en el hogar sale del roster de F8: mientras no llega, nadie puede escribir.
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
