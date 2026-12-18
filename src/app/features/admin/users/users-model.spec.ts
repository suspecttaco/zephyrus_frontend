import { ROLE_LABELS, ROLE_ORDER, type GlobalRole } from "@app/core/auth";
import {
    ROLE_CHOICES,
    ROLE_DESCRIPTIONS,
    ROLE_ICONS,
    ROLE_TONES,
    canChangeRole,
    isDemotion,
    isPromotion,
} from "./users-model";

const ROLES = Object.keys(ROLE_ORDER) as GlobalRole[];

describe("modelo de usuarios", () => {
    it("las tablas de tono, icono y descripción cubren exactamente los tres roles", () => {
        for (const table of [ROLE_TONES, ROLE_ICONS, ROLE_DESCRIPTIONS, ROLE_LABELS]) {
            expect(Object.keys(table).sort()).toEqual([...ROLES].sort());
        }
        expect([...ROLE_CHOICES].sort()).toEqual([...ROLES].sort());
        for (const role of ROLES) {
            expect(ROLE_DESCRIPTIONS[role].length).toBeGreaterThan(0);
        }
    });

    it("la fila de la propia sesión no se puede cambiar", () => {
        expect(canChangeRole("a", "a")).toBe(false);
        expect(canChangeRole("a", "b")).toBe(true);
        expect(canChangeRole("a", null)).toBe(true);
    });

    it.each([
        ["MEMBER", "HOUSEHOLD_ADMIN", true, false],
        ["READER", "HOUSEHOLD_ADMIN", true, false],
        ["HOUSEHOLD_ADMIN", "MEMBER", false, true],
        ["HOUSEHOLD_ADMIN", "READER", false, true],
        ["MEMBER", "READER", false, false],
        ["READER", "MEMBER", false, false],
        ["MEMBER", "MEMBER", false, false],
        ["HOUSEHOLD_ADMIN", "HOUSEHOLD_ADMIN", false, false],
    ] as const)("%s → %s: promoción %s, degradación %s", (from, to, promotion, demotion) => {
        expect(isPromotion(from, to)).toBe(promotion);
        expect(isDemotion(from, to)).toBe(demotion);
    });
});
