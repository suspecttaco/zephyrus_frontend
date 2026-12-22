import { chipClasses, dueChip, statusClasses } from "./recurring-view";

describe("recurring-view", () => {
    it("los chips de escritorio usan px-gutter-md y los móviles px-4 con peso por estado", () => {
        expect(chipClasses(true, false)).toContain("bg-primary");
        expect(chipClasses(true, false)).toContain("px-gutter-md");
        expect(chipClasses(false, false)).toContain("hover:bg-surface-container");
        expect(chipClasses(true, true)).toContain("px-4");
        expect(chipClasses(true, true)).toContain("font-semibold");
        expect(chipClasses(false, true)).toContain("font-medium");
        expect(chipClasses(false, true)).toContain("text-on-surface-variant");
        expect(chipClasses(false, false)).toContain("min-h-11");
    });

    it("la insignia de vencimiento: aviso hasta 3 días, neutra después y error si ya pasó", () => {
        expect(dueChip("2026-12-14", "2026-12-14", false)?.classes).toContain("bg-warning-container");
        expect(dueChip("2026-12-18", "2026-12-14", false)?.classes).toContain("bg-surface-container");
        expect(dueChip("2026-12-12", "2026-12-14", false)).toEqual({
            text: "Venció hace 2 días",
            classes: expect.stringContaining("bg-error-container") as string,
        });
    });

    it("en móvil hoy es secundaria, la semana próxima primaria y lo lejano neutro", () => {
        expect(dueChip("2026-12-14", "2026-12-14", true)?.classes).toContain("bg-secondary-container");
        expect(dueChip("2026-12-21", "2026-12-14", true)?.classes).toContain("bg-primary-container");
        expect(dueChip("2026-12-22", "2026-12-14", true)?.classes).toContain("bg-surface-container");
        expect(dueChip("2026-12-12", "2026-12-14", true)?.classes).toContain("bg-error-container");
    });

    it("la insignia de la ficha usa label-sm en escritorio y relleno px-3 py-1 en móvil", () => {
        expect(dueChip("2026-12-14", "2026-12-14", false, "detail")?.classes).toContain("text-label-sm");
        expect(dueChip("2026-12-14", "2026-12-14", false)?.classes).toContain("text-label-md");
        expect(dueChip("2026-12-14", "2026-12-14", true, "detail")?.classes).toContain("px-3 py-1");
    });

    it("los estados de ocurrencia se pintan por tono", () => {
        expect(statusClasses("success")).toContain("bg-success-container");
        expect(statusClasses("neutral")).toContain("text-on-surface-variant");
    });
});
