import type { GlobalRole } from "@app/core/auth";
import { ANA_ID, LUIS_ID, member, REA_ID, trio } from "./group-fixtures";
import {
    adminCount,
    canCreate,
    canLeave,
    canManage,
    canWriteInGroup,
    GROUP_ROLE_LABELS,
    isLastAdmin,
    isUuid,
    roleOf,
    roleOptionsFor,
    sortByName,
    suffixId,
    type GroupRole,
} from "./group-model";
import { group } from "./group-fixtures";

describe("canManage", () => {
    const globals: (GlobalRole | null)[] = ["READER", "MEMBER", "SYSTEM_ADMIN", null];
    const roles: (GroupRole | null)[] = ["GROUP_ADMIN", "MEMBER", "READER", null];

    it.each(
        globals.flatMap((global) =>
            roles.map(
                (role) =>
                    [
                        global,
                        role,
                        (global === "MEMBER" || global === "SYSTEM_ADMIN") && role === "GROUP_ADMIN",
                    ] as const,
            ),
        ),
    )("rol global %s y rol del grupo %s → %s", (global, role, expected) => {
        expect(canManage(global, role)).toBe(expected);
    });
});

describe("canWriteInGroup", () => {
    it.each(
        (["READER", "MEMBER", "SYSTEM_ADMIN", null] as const).flatMap((global) =>
            (["GROUP_ADMIN", "MEMBER", "READER", null] as const).map(
                (role) =>
                    [
                        global,
                        role,
                        (global === "MEMBER" || global === "SYSTEM_ADMIN") &&
                            (role === "GROUP_ADMIN" || role === "MEMBER"),
                    ] as const,
            ),
        ),
    )("rol global %s y rol del grupo %s → %s", (global, role, expected) => {
        expect(canWriteInGroup(global, role)).toBe(expected);
    });
});

describe("GROUP_ROLE_LABELS", () => {
    it("nombra al administrador del hogar, distinto del rol global", () => {
        expect(GROUP_ROLE_LABELS).toEqual({
            GROUP_ADMIN: "Administrador del hogar",
            MEMBER: "Miembro",
            READER: "Lector",
        });
    });
});

describe("canCreate", () => {
    it.each([
        ["READER", false],
        ["MEMBER", true],
        ["SYSTEM_ADMIN", true],
        [null, false],
    ] as const)("%s → %s", (role, expected) => {
        expect(canCreate(role)).toBe(expected);
    });
});

describe("administradores", () => {
    it("cuenta administradores y detecta al último", () => {
        expect(adminCount(trio())).toBe(1);
        expect(isLastAdmin(trio(), ANA_ID)).toBe(true);
        expect(isLastAdmin(trio(), LUIS_ID)).toBe(false);
        expect(isLastAdmin([...trio(), member("x", "GROUP_ADMIN")], ANA_ID)).toBe(false);
    });

    it("el último administrador solo ofrece su propio rol; el resto, los tres", () => {
        const members = trio();
        expect(roleOptionsFor(members, members[0] ?? member("x", "GROUP_ADMIN"))).toEqual(["GROUP_ADMIN"]);
        expect(roleOptionsFor(members, members[1] ?? member("x", "MEMBER"))).toEqual([
            "GROUP_ADMIN",
            "MEMBER",
            "READER",
        ]);
    });

    it("canLeave permite a miembros y lectores, no al único administrador ni a quien no es miembro", () => {
        expect(canLeave(trio(), LUIS_ID)).toEqual({ allowed: true });
        expect(canLeave(trio(), REA_ID)).toEqual({ allowed: true });
        expect(canLeave(trio(), ANA_ID)).toEqual({ allowed: false, reason: "last_admin" });
        expect(canLeave(trio(), "otro")).toEqual({ allowed: false, reason: "not_member" });
        expect(canLeave(trio(), null)).toEqual({ allowed: false, reason: "not_member" });
        expect(canLeave([...trio(), member("x", "GROUP_ADMIN")], ANA_ID)).toEqual({ allowed: true });
    });

    it("roleOf devuelve el rol o null", () => {
        expect(roleOf(trio(), REA_ID)).toBe("READER");
        expect(roleOf(trio(), "otro")).toBeNull();
    });
});

describe("identificadores", () => {
    it("suffixId toma los cuatro últimos caracteres en minúsculas", () => {
        expect(suffixId("aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaA1B2")).toBe("a1b2");
    });

    it.each([
        ["0b6f6d52-7d9c-4a45-8b7b-2d1d5b3e8c11", true],
        ["0B6F6D52-7D9C-4A45-8B7B-2D1D5B3E8C11", true],
        ["abc", false],
        ["", false],
        ["0b6f6d52-7d9c-4a45-8b7b-2d1d5b3e8c1", false],
        [null, false],
    ] as const)("isUuid(%s) → %s", (value, expected) => {
        expect(isUuid(value)).toBe(expected);
    });
});

describe("sortByName", () => {
    it("ordena con reglas es-MX sin mutar la lista", () => {
        const list = [
            group({ id: "1", name: "zeta" }),
            group({ id: "2", name: "Ángel" }),
            group({ id: "3", name: "Banco" }),
        ];
        expect(sortByName(list).map((item) => item.name)).toEqual(["Ángel", "Banco", "zeta"]);
        expect(list.map((item) => item.name)).toEqual(["zeta", "Ángel", "Banco"]);
    });
});
