import type { Group, GroupBody, GroupRole } from "@app/core/groups";
import type { BadgeTone } from "@app/shared";
import { GROUP_TEXTS } from "./groups-texts";

export interface GroupFormValue {
    name: string;
    description: string;
}

export const EMPTY_FORM: GroupFormValue = { name: "", description: "" };

export function toFormValue(group: Group): GroupFormValue {
    return { name: group.name, description: group.description ?? "" };
}

export function buildCreateBody(value: GroupFormValue): GroupBody {
    const description = value.description.trim();
    return description === "" ? { name: value.name.trim() } : { name: value.name.trim(), description };
}

// Devuelve null si no hay diferencias; el backend rechaza `description: ""`, así que borrarla se envía como null.
export function buildUpdateBody(original: Group, value: GroupFormValue): Partial<GroupBody> | null {
    const body: Partial<GroupBody> = {};
    const name = value.name.trim();
    if (name !== original.name) {
        body.name = name;
    }
    const description = value.description.trim();
    const before = original.description ?? "";
    if (description !== before) {
        body.description = description === "" ? null : description;
    }
    return Object.keys(body).length === 0 ? null : body;
}

export function isPristine(value: GroupFormValue): boolean {
    return value.name === "" && value.description === "";
}

export function memberCountLabel(count: number): string {
    return GROUP_TEXTS.memberCount(count);
}

export interface RoleBadge {
    label: string;
    icon: string;
    tone: BadgeTone;
}

const ROLE_BADGES: Record<GroupRole, RoleBadge> = {
    GROUP_ADMIN: { label: GROUP_TEXTS.roles.GROUP_ADMIN, icon: "bolt", tone: "info" },
    MEMBER: { label: GROUP_TEXTS.roles.MEMBER, icon: "person", tone: "neutral" },
    READER: { label: GROUP_TEXTS.roles.READER, icon: "visibility", tone: "neutral" },
};

export function roleBadge(role: GroupRole): RoleBadge {
    return ROLE_BADGES[role];
}
