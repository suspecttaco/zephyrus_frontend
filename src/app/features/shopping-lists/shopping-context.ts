import type { AuthService } from "@app/core/auth";
import type { MemberDirectory } from "@app/core/groups";
import { canContribute } from "./shopping-model";

export type RoleState = "pending" | "failed" | "ready";

export interface ShoppingContext {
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

// Mientras el roster no llega, quien no es administrador global no puede escribir.
export function contextFor(auth: AuthService, directory: MemberDirectory, groupId: string | null): ShoppingContext {
    const roster = groupId === null ? undefined : directory.rosterOf(groupId);
    const groupRole = roster?.status === "ready" ? roster.role : null;
    return { me: auth.user()?.id ?? null, canWrite: canContribute(auth.role(), groupRole) };
}
