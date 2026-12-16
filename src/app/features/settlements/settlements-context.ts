import type { AuthService } from "@app/core/auth";
import { canManage, type MemberDirectory } from "@app/core/groups";
import { canWriteSettlements, type ActionContext } from "@app/core/settlements";

export type RoleState = "pending" | "failed" | "ready";

export function roleStateOf(directory: MemberDirectory, groupId: string | null): RoleState {
    const roster = groupId === null ? undefined : directory.rosterOf(groupId);
    if (roster?.status === "ready") {
        return "ready";
    }
    return roster?.status === "failed" ? "failed" : "pending";
}

// El rol en el hogar sale del roster de F8: mientras no llega, quien no es administrador global no puede escribir.
export function contextFor(auth: AuthService, directory: MemberDirectory, groupId: string | null): ActionContext {
    const roster = groupId === null ? undefined : directory.rosterOf(groupId);
    const groupRole = roster?.status === "ready" ? roster.role : null;
    const global = auth.role();
    return {
        me: auth.user()?.id ?? null,
        canWrite: canWriteSettlements(global, groupRole),
        manager: canManage(global, groupRole),
    };
}
