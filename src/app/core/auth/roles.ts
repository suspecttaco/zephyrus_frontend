import type { components } from "@app/core/api";

export type GlobalRole = components["schemas"]["User"]["role"];

export const ROLE_ORDER: Record<GlobalRole, number> = {
    READER: 0,
    MEMBER: 1,
    HOUSEHOLD_ADMIN: 2,
};

export const ROLE_LABELS: Record<GlobalRole, string> = {
    HOUSEHOLD_ADMIN: "Administrador del hogar",
    MEMBER: "Miembro",
    READER: "Lector",
};
