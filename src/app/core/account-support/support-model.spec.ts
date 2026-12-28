import { isOpen, reasonProblem, waitLabel } from "./support-model";

describe("modelo de soporte", () => {
    it("el motivo admite de 10 a 500 caracteres tras recortar", () => {
        expect(reasonProblem("   ")).toBe("Escribe el motivo.");
        expect(reasonProblem(`  ${"a".repeat(9)}  `)).toBe("Escribe al menos 10 caracteres.");
        expect(reasonProblem("a".repeat(10))).toBeNull();
        expect(reasonProblem("a".repeat(500))).toBeNull();
        expect(reasonProblem("a".repeat(501))).toBe("Escribe como máximo 500 caracteres.");
        expect(reasonProblem(`${"a".repeat(4)}\r\n${"a".repeat(5)}`)).toBeNull();
    });

    it.each([
        [59, "00:59"],
        [600, "10:00"],
        [3599, "59:59"],
        [3600, "1 h"],
        [86_400, "24 h"],
        [172_799, "48 h"],
        [172_800, "2 días"],
        [2_592_000, "30 días"],
    ])("una espera de %i s se anuncia como %s", (seconds, label) => {
        expect(waitLabel(seconds)).toBe(label);
    });

    it("solo un cambio de correo sin cerrar está abierto", () => {
        expect(isOpen({ kind: "email_change", status: "AWAITING_CONFIRMATION" })).toBe(true);
        expect(isOpen({ kind: "email_change", status: "SCHEDULED" })).toBe(true);
        expect(isOpen({ kind: "email_change", status: "APPLIED" })).toBe(false);
        expect(isOpen({ kind: "password_link", status: "PENDING" })).toBe(false);
    });
});
