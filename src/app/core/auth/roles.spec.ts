import { ROLE_LABELS, ROLE_ORDER } from "./roles";

describe("roles", () => {
    it("ordena lector < miembro < administrador del hogar", () => {
        expect(ROLE_ORDER.READER).toBeLessThan(ROLE_ORDER.MEMBER);
        expect(ROLE_ORDER.MEMBER).toBeLessThan(ROLE_ORDER.HOUSEHOLD_ADMIN);
    });

    it("tiene los textos en español", () => {
        expect(ROLE_LABELS).toEqual({
            HOUSEHOLD_ADMIN: "Administrador del hogar",
            MEMBER: "Miembro",
            READER: "Lector",
        });
    });
});
