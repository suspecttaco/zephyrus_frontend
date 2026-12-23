import { Component, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { query } from "@app/testing/dom";
import { setFormat } from "../format/format-settings";
import { monthLabel, shiftMonth } from "./month";
import { MonthStepperComponent } from "./month-stepper.component";

@Component({
    imports: [MonthStepperComponent],
    template: `<zx-month-stepper
        [value]="value()"
        [min]="min"
        [max]="max"
        current="2026-12"
        (valueChange)="value.set($event)"
    />`,
})
class HostComponent {
    readonly value = signal("2026-12");
    readonly min = "2026-11";
    readonly max = "2027-01";
}

function setup() {
    const fixture = TestBed.createComponent(HostComponent);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    const click = (testId: string) => {
        query(el, `[data-testid='${testId}']`).click();
        fixture.detectChanges();
    };
    return { fixture, host: fixture.componentInstance, el, click };
}

describe("shiftMonth y monthLabel", () => {
    it.each([
        ["2026-12", 1, "2027-01"],
        ["2027-01", -1, "2026-12"],
        ["2026-03", -3, "2025-12"],
        ["2026-12", 13, "2028-01"],
        ["2026-01", -60, "2021-01"],
    ])("%s %i meses → %s", (month, delta, expected) => {
        expect(shiftMonth(month, delta)).toBe(expected);
    });

    it("rechaza un mes mal formado y etiqueta en español", () => {
        expect(() => shiftMonth("2026-13", 1)).toThrow(RangeError);
        expect(monthLabel("2026-12")).toBe("diciembre de 2026");
    });
});

describe("MonthStepperComponent", () => {
    it("muestra la etiqueta viva y botones de 44 px con nombre", () => {
        const { el } = setup();
        const label = query(el, "[data-testid='month-label']");
        expect(label.textContent.trim()).toBe("diciembre de 2026");
        expect(label.getAttribute("aria-live")).toBe("polite");
        expect(query(el, "[data-testid='month-previous']").getAttribute("aria-label")).toBe("Mes anterior");
        expect(query(el, "[data-testid='month-previous']").className).toContain("min-h-11");
    });

    it("cambia de mes y ofrece «Este mes» solo fuera del mes en curso", () => {
        const { el, click, host, fixture } = setup();
        expect(el.querySelector("[data-testid='month-today']")).toBeNull();
        click("month-next");
        expect(host.value()).toBe("2027-01");
        expect(query(el, "[data-testid='month-today']").textContent.trim()).toBe("Este mes");
        click("month-today");
        fixture.detectChanges();
        expect(host.value()).toBe("2026-12");
    });

    it("en los límites marca aria-disabled y no emite", () => {
        const { el, click, host, fixture } = setup();
        click("month-previous");
        expect(host.value()).toBe("2026-11");
        expect(query(el, "[data-testid='month-previous']").getAttribute("aria-disabled")).toBe("true");
        click("month-previous");
        expect(host.value()).toBe("2026-11");
        host.value.set("2027-01");
        fixture.detectChanges();
        click("month-next");
        expect(host.value()).toBe("2027-01");
        expect(query(el, "[data-testid='month-next']").getAttribute("aria-disabled")).toBe("true");
    });

    it("los botones son nativos y se activan con el teclado", () => {
        const { el } = setup();
        expect(query(el, "[data-testid='month-next']").tagName).toBe("BUTTON");
    });
});

describe("monthLabel por locale", () => {
    it.each([
        ["es-MX", "diciembre de 2026"],
        ["es-ES", "diciembre de 2026"],
        ["en-US", "December 2026"],
        ["en-GB", "December 2026"],
        ["pt-BR", "dezembro de 2026"],
    ])("%s → %s", (locale, expected) => {
        setFormat({ locale, currency: "MXN" });
        expect(monthLabel("2026-12")).toBe(expected);
        expect(monthLabel("2026-12", "es-MX")).toBe("diciembre de 2026");
    });
});

describe("MonthStepperComponent compacto", () => {
    it.each([
        ["sm", "md:h-9"],
        ["md", "md:h-10"],
    ] as const)("F46: el tamaño %s mide 44 px en móvil y %s en escritorio", (size, desktop) => {
        const fixture = TestBed.createComponent(MonthStepperComponent);
        fixture.componentRef.setInput("value", "2026-12");
        fixture.componentRef.setInput("size", size);
        fixture.detectChanges();
        const el = fixture.nativeElement as HTMLElement;
        const previous = query(el, "[data-testid='month-previous']");
        expect(previous.classList.contains("h-11")).toBe(true);
        expect(previous.classList.contains(desktop)).toBe(true);
        expect(query(el, "[data-testid='month-label']").classList.contains("text-title-md")).toBe(true);
    });
});
