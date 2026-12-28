import type { components } from "@app/core/api";
import { ROLE_LABELS, ROLE_ORDER, type GlobalRole } from "@app/core/auth";
import type { BadgeTone } from "@app/shared";

export type UserRecord = components["schemas"]["User"];
export type UserPage = components["schemas"]["UserPage"];

export const ROLE_TONES = {
    SYSTEM_ADMIN: "info",
    MEMBER: "neutral",
    READER: "warning",
} as const satisfies Record<GlobalRole, BadgeTone>;

export const ROLE_ICONS = {
    SYSTEM_ADMIN: "admin_panel_settings",
    MEMBER: "person",
    READER: "visibility",
} as const satisfies Record<GlobalRole, string>;

export const ROLE_DESCRIPTIONS = {
    SYSTEM_ADMIN:
        "Gestiona roles, categorías y bitácora. En un hogar solo actúa si es miembro, con el rol que tenga en él.",
    MEMBER: "Usa sus cuentas y participa en los hogares a los que pertenece.",
    READER: "Solo consulta; no puede registrar ni cambiar información.",
} as const satisfies Record<GlobalRole, string>;

export const ROLE_CHOICES: readonly GlobalRole[] = ["SYSTEM_ADMIN", "MEMBER", "READER"];

export function roleLabel(role: GlobalRole): string {
    return ROLE_LABELS[role];
}

// El servidor decide si el cambio es válido; aquí solo se evita lo evidente y se avisa de lo delicado.
export function canChangeRole(userId: string, sessionUserId: string | null): boolean {
    return userId !== sessionUserId;
}

export function isPromotion(from: GlobalRole, to: GlobalRole): boolean {
    return to === "SYSTEM_ADMIN" && ROLE_ORDER[to] > ROLE_ORDER[from];
}

export function isDemotion(from: GlobalRole, to: GlobalRole): boolean {
    return from === "SYSTEM_ADMIN" && ROLE_ORDER[to] < ROLE_ORDER[from];
}
