import { closestUsage, isHouseholdResource, resourceNotice, writesNotice, type ResourceUsage } from "./limits-model";

const accounts = (used: number, limit = 100): ResourceUsage => ({ resource: "accounts", used, limit });

describe("avisos de uso", () => {
    it.each([
        [0, null],
        [79, null],
        [80, { tone: "warning", text: "80 de 100 cuentas. Quedan 20." }],
        [99, { tone: "warning", text: "99 de 100 cuentas. Queda 1." }],
        [100, { tone: "error", text: "Llegaste al máximo de 100 cuentas. Elimina una sin uso para crear otra." }],
        [101, { tone: "error", text: "Llegaste al máximo de 100 cuentas. Elimina una sin uso para crear otra." }],
    ])("con %i de 100", (used, expected) => {
        expect(resourceNotice(accounts(used))).toEqual(expected);
    });

    it("el umbral se redondea hacia arriba", () => {
        expect(resourceNotice(accounts(7, 9))).toBeNull();
        expect(resourceNotice(accounts(8, 9))?.tone).toBe("warning");
    });

    it("sin datos no hay aviso", () => {
        expect(resourceNotice(null)).toBeNull();
        expect(writesNotice(null)).toBeNull();
    });

    it("entre contactos manda el que esté más cerca de su tope", () => {
        const usages: ResourceUsage[] = [
            { resource: "contacts_active", used: 50, limit: 200 },
            { resource: "contacts_total", used: 900, limit: 1000 },
        ];
        expect(closestUsage(usages, ["contacts_total", "contacts_active"])?.resource).toBe("contacts_total");
        expect(closestUsage(usages, ["accounts"])).toBeNull();
    });

    it.each([
        [399, 0, null],
        [400, 0, { tone: "warning", text: "Hoy llevas 400 de 500 cambios." }],
        [500, 3000, { tone: "error", text: "Llegaste al máximo de cambios de hoy. Podrás guardar en 50:00." }],
        [500, 0, { tone: "error", text: "Llegaste al máximo de cambios de hoy. Podrás guardar más tarde." }],
    ])("cupo con %i cambios y %i s", (used, resetInSeconds, expected) => {
        expect(writesNotice({ used, limit: 500, resetInSeconds })).toEqual(expected);
    });
});

describe("invitaciones pendientes", () => {
    it("son un recurso del hogar", () => {
        expect(isHouseholdResource("household_invitations")).toBe(true);
        expect(resourceNotice({ resource: "household_invitations", used: 9, limit: 10 })?.text).toBe(
            "9 de 10 invitaciones pendientes. Queda 1.",
        );
    });
});
