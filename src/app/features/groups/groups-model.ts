import { isLastAdmin, type Group, type GroupBody, type GroupRole, type Member } from "@app/core/groups";
import type { GroupChipTone } from "./group-chip.component";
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
    tone: GroupChipTone;
}

const ROLE_BADGES: Record<GroupRole, RoleBadge> = {
    GROUP_ADMIN: { label: GROUP_TEXTS.roles.GROUP_ADMIN, icon: "bolt", tone: "primary" },
    MEMBER: { label: GROUP_TEXTS.roles.MEMBER, icon: "person", tone: "neutral" },
    READER: { label: GROUP_TEXTS.roles.READER, icon: "visibility", tone: "neutral" },
};

export function roleBadge(role: GroupRole): RoleBadge {
    return ROLE_BADGES[role];
}

export function createdLine(createdOn: string, count: number | null): string {
    return count === null
        ? GROUP_TEXTS.createdOn(createdOn)
        : GROUP_TEXTS.createdWithCount(createdOn, memberCountLabel(count));
}

export interface HeaderCardModel {
    countLabel: string | null;
    showActive: boolean;
    role: RoleBadge | null;
}

export function headerCardModel(input: {
    memberCount: number | null;
    isActive: boolean;
    myRole: GroupRole | null;
}): HeaderCardModel {
    return {
        countLabel: input.memberCount === null ? null : memberCountLabel(input.memberCount),
        showActive: input.isActive,
        role: input.myRole === null ? null : roleBadge(input.myRole),
    };
}

export interface MemberRowModel {
    // La API no da nombres: sin nombre conocido el título es «Miembro ·xxxx» y se pinta en monoespaciada.
    mono: boolean;
    showYou: boolean;
    // El único administrador no se quita ni se degrada: la fila lleva su nota en lugar de «Quitar».
    soleAdmin: boolean;
    canRemove: boolean;
    role: RoleBadge;
}

export function memberRowModel(input: {
    member: Member;
    members: readonly Member[];
    known: boolean;
    isSelf: boolean;
    canManage: boolean;
}): MemberRowModel {
    const soleAdmin = isLastAdmin(input.members, input.member.userId);
    return {
        mono: !input.known,
        showYou: input.isSelf,
        soleAdmin,
        canRemove: input.canManage && !input.isSelf && !soleAdmin,
        role: roleBadge(input.member.role),
    };
}
