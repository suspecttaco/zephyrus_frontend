import { REPORTS_TEXTS } from "./reports-texts";

function strings(value: unknown, out: string[] = []): string[] {
    if (typeof value === "string") {
        out.push(value);
    } else if (typeof value === "function") {
        const sample = (value as (...args: unknown[]) => unknown)("x", "y", "z");
        strings(sample, out);
    } else if (typeof value === "object" && value !== null) {
        for (const item of Object.values(value)) {
            strings(item, out);
        }
    }
    return out;
}

describe("REPORTS_TEXTS", () => {
    it("ninguna frase deja placeholders sin resolver", () => {
        for (const text of strings(REPORTS_TEXTS)) {
            expect(text).not.toMatch(/\$\{|\{\w+\}|undefined|NaN/);
        }
    });

    it("los plurales concuerdan", () => {
        expect(REPORTS_TEXTS.budgets.total(1)).toBe("1 presupuesto");
        expect(REPORTS_TEXTS.budgets.total(3)).toBe("3 presupuestos");
        expect(REPORTS_TEXTS.categories.total(1)).toBe("1 categoría");
        expect(REPORTS_TEXTS.errors.busyAfter(1)).toContain("1 segundo.");
        expect(REPORTS_TEXTS.errors.busyAfter(7)).toContain("7 segundos.");
    });

    it("los avisos fijos coinciden con el spec", () => {
        expect(REPORTS_TEXTS.budgets.noEdit).toBe(
            "Un presupuesto no se puede editar ni eliminar después; si te equivocas, tendrás que dejarlo hasta que termine su periodo.",
        );
        expect(REPORTS_TEXTS.form.conflict).toBe(
            "Ya existe un presupuesto de esa categoría que se cruza con ese periodo.",
        );
        expect(REPORTS_TEXTS.unknown.message).toBe(
            "No pudimos confirmar si se guardó. Revisa tus presupuestos antes de reintentar.",
        );
        expect(REPORTS_TEXTS.export.contentNote).toBe("Incluye solo datos del hogar, no tus cuentas personales.");
    });

    it("no usa tecnicismos", () => {
        const all = strings(REPORTS_TEXTS).join(" ");
        expect(all).not.toMatch(/cohorte|\bhecho\b/i);
    });
});
