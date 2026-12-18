import type { components } from "@app/core/api";
import { ROLE_LABELS, ROLE_ORDER, type GlobalRole } from "@app/core/auth";
import type { BadgeTone } from "@app/shared";

export type UserRecord = components["schemas"]["User"];
export type UserPage = components["schemas"]["UserPage"];

export const ROLE_TONES = {
    HOUSEHOLD_ADMIN: "info",
    MEMBER: "neutral",
    READER: "warning",
} as const satisfies Record<GlobalRole, BadgeTone>;

export const ROLE_ICONS = {
    HOUSEHOLD_ADMIN: "admin_panel_settings",
    MEMBER: "person",
    READER: "visibility",
} as const satisfies Record<GlobalRole, string>;

export const ROLE_DESCRIPTIONS = {
    HOUSEHOLD_ADMIN: "Gestiona roles, ve la bitácora y los hogares de todas las personas.",
    MEMBER: "Usa sus cuentas y participa en los hogares a los que pertenece.",
    READER: "Solo consulta; no puede registrar ni cambiar información.",
} as const satisfies Record<GlobalRole, string>;

export const ROLE_CHOICES: readonly GlobalRole[] = ["HOUSEHOLD_ADMIN", "MEMBER", "READER"];

export function roleLabel(role: GlobalRole): string {
    return ROLE_LABELS[role];
}

// El servidor decide si el cambio es válido; aquí solo se evita lo evidente y se avisa de lo delicado.
export function canChangeRole(userId: string, sessionUserId: string | null): boolean {
    return userId !== sessionUserId;
}

export function isPromotion(from: GlobalRole, to: GlobalRole): boolean {
    return to === "HOUSEHOLD_ADMIN" && ROLE_ORDER[to] > ROLE_ORDER[from];
}

export function isDemotion(from: GlobalRole, to: GlobalRole): boolean {
    return from === "HOUSEHOLD_ADMIN" && ROLE_ORDER[to] < ROLE_ORDER[from];
}
