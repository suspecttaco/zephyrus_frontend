import type { AuthService } from "@app/core/auth";
import { canManage, type MemberDirectory } from "@app/core/groups";

export type RoleState = "pending" | "failed" | "ready";

export interface ReportsContext {
    me: string | null;
    canWrite: boolean;
}

export function roleStateOf(directory: MemberDirectory, groupId: string | null): RoleState {
    const roster = groupId === null ? undefined : directory.rosterOf(groupId);
    if (roster?.status === "ready") {
        return "ready";
    }
    return roster?.status === "failed" ? "failed" : "pending";
}

// Registrar presupuestos es de la administración del hogar; mientras el roster no llega nadie salvo el administrador global puede.
export function contextFor(auth: AuthService, directory: MemberDirectory, groupId: string | null): ReportsContext {
    const roster = groupId === null ? undefined : directory.rosterOf(groupId);
    const groupRole = roster?.status === "ready" ? roster.role : null;
    return { me: auth.user()?.id ?? null, canWrite: canManage(auth.role(), groupRole) };
}
