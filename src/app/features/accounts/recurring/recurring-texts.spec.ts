import { ERROR_MESSAGES } from "@app/core/api";
import { RECURRING_MESSAGES, RECURRING_TEXTS } from "./recurring-texts";

const ENGLISH = /\b(the|must|required|invalid|cannot|please)\b/i;

function collect(value: unknown, into: string[]): void {
    if (typeof value === "string") {
        into.push(value);
    } else if (Array.isArray(value)) {
        value.forEach((item) => {
            collect(item, into);
        });
    } else if (typeof value === "object" && value !== null) {
        Object.values(value).forEach((item) => {
            collect(item, into);
        });
    }
}

describe("RECURRING_TEXTS y RECURRING_MESSAGES", () => {
    it("ningún texto fijo parece estar en inglés", () => {
        const texts: string[] = [];
        collect(RECURRING_TEXTS, texts);
        collect(RECURRING_MESSAGES, texts);
        collect(ERROR_MESSAGES, texts);
        expect(texts.filter((text) => ENGLISH.test(text))).toEqual([]);
    });

    it("los mensajes por campo no repiten reglas ni claves", () => {
        const fields = Object.keys(RECURRING_MESSAGES.fields ?? {});
        expect(new Set(fields).size).toBe(fields.length);
        for (const rules of Object.values(RECURRING_MESSAGES.fields ?? {})) {
            const keys = Object.keys(rules);
            expect(new Set(keys).size).toBe(keys.length);
        }
    });

    it("cada campo de los mensajes tiene un texto de reserva salvo los que usan solo el catálogo", () => {
        const fallbacks = Object.keys(RECURRING_MESSAGES.fieldFallbacks ?? {});
        expect(new Set(fallbacks).size).toBe(fallbacks.length);
        expect(fallbacks).toEqual(
            expect.arrayContaining(["name", "amountInCents", "payDay", "payMonth", "postedDate"]),
        );
    });

    it("los textos de errores del catálogo central no se duplican aquí", () => {
        const central = new Set(Object.values(ERROR_MESSAGES));
        const own: string[] = [];
        collect(RECURRING_TEXTS, own);
        expect(own.filter((text) => central.has(text))).toEqual([]);
    });

    it("los textos de interfaz usan montos y fechas ya formateados por quien los llama", () => {
        expect(RECURRING_TEXTS.confirmedToast("Internet")).toBe("Pago de Internet confirmado");
        expect(RECURRING_TEXTS.confirmedShiftedToast("Internet", "15 ene 2027")).toBe(
            "Pago de Internet confirmado. Pasa al ciclo siguiente: cuenta en el corte del 15 ene 2027.",
        );
        expect(RECURRING_TEXTS.overdueNotice(1, false)).toBe("Tienes 1 pago vencido");
        expect(RECURRING_TEXTS.overdueNotice(3, false)).toBe("Tienes 3 pagos vencidos");
        expect(RECURRING_TEXTS.overdueNotice(2, true)).toBe("Tienes al menos 2 pagos vencidos");
        expect(RECURRING_TEXTS.processingDelay(4)).toBe("Se asienta 4 días después");
        expect(RECURRING_TEXTS.processingDelay(1)).toBe("Se asienta 1 día después");
    });

    it("los textos de los modales coinciden con el diseño", () => {
        expect(RECURRING_TEXTS.formSubtitle).toBe("Define cada cuánto se paga y a qué cuenta se carga.");
        expect(RECURRING_TEXTS.namePlaceholder).toBe("Ej. Internet o Renta");
        expect(RECURRING_TEXTS.dayDown).toBe("Disminuir día de pago");
        expect(RECURRING_TEXTS.dayUp).toBe("Aumentar día de pago");
        expect(RECURRING_TEXTS.processingDown).toBe("Disminuir días de asiento");
        expect(RECURRING_TEXTS.processingUp).toBe("Aumentar días de asiento");
        expect(RECURRING_TEXTS.processingLabel).toBe("Días que tarda el banco en asentarlo");
        expect(RECURRING_TEXTS.confirmSubtitle("Internet", "19 dic 2026")).toBe("Internet · Pago del 19 dic 2026");
        expect(RECURRING_TEXTS.changeAccount).toBe("Para cambiarla, edita el pago.");
    });

    it("los textos de la calca coinciden con el diseño", () => {
        expect(RECURRING_TEXTS.kicker).toBe("Pagos · Pagos periódicos");
        expect(RECURRING_TEXTS.newPaymentShort).toBe("Nuevo pago");
        expect(RECURRING_TEXTS.backToList).toBe("Volver a Pagos recurrentes");
        expect(RECURRING_TEXTS.detailKicker("Servicios")).toBe("Pago recurrente · Servicios");
        expect(RECURRING_TEXTS.monthTotal("$9,598.00")).toBe("Total: $9,598.00");
        expect(RECURRING_TEXTS.settingsTitle).toBe("Configuración del pago");
        expect(RECURRING_TEXTS.accountAndCategory).toBe("Cuenta · Categoría");
        expect(RECURRING_TEXTS.monthCount(3)).toBe("3 pagos en el mes");
        expect(RECURRING_TEXTS.paymentCount(1)).toBe("1 pago recurrente");
    });
});
