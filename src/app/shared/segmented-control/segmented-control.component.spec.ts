import { Component, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { form, FormField } from "@angular/forms/signals";
import { query } from "@app/testing/dom";
import { SegmentedControlComponent, type SegmentedOption } from "./segmented-control.component";

const OPTIONS: SegmentedOption[] = [
    { value: "DEBIT", label: "Débito" },
    { value: "CREDIT", label: "Crédito" },
    { value: "CASH", label: "Efectivo" },
];

@Component({
    imports: [SegmentedControlComponent],
    template: `<zx-segmented-control
        label="Tipo de cuenta"
        [options]="options()"
        [disabled]="disabled()"
        [size]="size()"
        [(value)]="value"
    />`,
})
class HostComponent {
    readonly options = signal(OPTIONS);
    readonly disabled = signal(false);
    readonly size = signal<"md" | "lg">("lg");
    readonly value = signal("DEBIT");
}

@Component({
    imports: [SegmentedControlComponent, FormField],
    template: `<zx-segmented-control label="Tipo de cuenta" [options]="options" [formField]="f.type" />`,
})
class FormHostComponent {
    readonly options = OPTIONS;
    readonly model = signal({ type: "CREDIT" });
    readonly f = form(this.model);
}

@Component({
    imports: [SegmentedControlComponent],
    template: `<zx-segmented-control label="Cómo" [pill]="true" [options]="options" [(value)]="value" />`,
})
class PillHostComponent {
    readonly options = OPTIONS.slice(0, 2);
    readonly value = signal("DEBIT");
}

function setup() {
    const fixture = TestBed.createComponent(HostComponent);
    document.body.append(fixture.nativeElement as HTMLElement);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    const radios = () => [...el.querySelectorAll<HTMLButtonElement>("[role='radio']")];
    return {
        fixture,
        host: fixture.componentInstance,
        el,
        radios,
        checked: () => radios().map((radio) => radio.getAttribute("aria-checked")),
        press: (key: string, target = document.activeElement as HTMLElement) => {
            target.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }));
            fixture.detectChanges();
        },
    };
}

describe("SegmentedControlComponent", () => {
    it("el tamaño por defecto es label-lg y «md» pasa las opciones a label-md", () => {
        const { fixture, host, radios } = setup();
        expect(radios().every((radio) => radio.classList.contains("text-label-lg"))).toBe(true);
        host.size.set("md");
        fixture.detectChanges();
        expect(radios().every((radio) => radio.classList.contains("text-label-md"))).toBe(true);
        expect(radios().some((radio) => radio.classList.contains("text-label-lg"))).toBe(false);
    });

    it("es un radiogroup con nombre y un radio por opción con aria-checked", () => {
        const { el, radios, checked } = setup();
        expect(query(el, "[role='radiogroup']").getAttribute("aria-label")).toBe("Tipo de cuenta");
        expect(radios().map((radio) => radio.textContent.trim())).toEqual(["Débito", "Crédito", "Efectivo"]);
        expect(checked()).toEqual(["true", "false", "false"]);
    });

    it("el indicador es decorativo, mide un tercio menos holguras y se desliza a la opción elegida", () => {
        const { fixture, host, el } = setup();
        const indicator = query(el, '[data-testid="segment-indicator"]');
        expect(indicator.getAttribute("aria-hidden")).toBe("true");
        expect(indicator.classList.contains("transition-transform")).toBe(true);
        expect(indicator.style.width).toMatch(/^calc\(33\.33\d*% - 5\.33\d*px\)$/);
        expect(indicator.style.translate).toContain("calc(0% + 0px)");
        host.value.set("CASH");
        fixture.detectChanges();
        expect(indicator.style.translate).toContain("calc(200% + 8px)");
    });

    it("sin valor reconocido no hay indicador", () => {
        const { fixture, host, el } = setup();
        host.value.set("OTRO");
        fixture.detectChanges();
        expect(el.querySelector('[data-testid="segment-indicator"]')).toBeNull();
    });

    it("solo la opción elegida entra en el orden de tabulación", () => {
        const { radios } = setup();
        expect(radios().map((radio) => radio.tabIndex)).toEqual([0, -1, -1]);
    });

    it("clic selecciona y emite el valor", () => {
        const { fixture, host, radios, checked } = setup();
        radios()[2]?.click();
        fixture.detectChanges();
        expect(host.value()).toBe("CASH");
        expect(checked()).toEqual(["false", "false", "true"]);
    });

    it("flecha derecha e izquierda mueven el foco y seleccionan, con vuelta al extremo", () => {
        const { host, radios, press } = setup();
        radios()[0]?.focus();
        press("ArrowRight");
        expect(host.value()).toBe("CREDIT");
        expect(document.activeElement).toBe(radios()[1]);
        press("ArrowLeft");
        press("ArrowLeft");
        expect(host.value()).toBe("CASH");
        expect(document.activeElement).toBe(radios()[2]);
    });

    it("salta las opciones deshabilitadas", () => {
        const { fixture, host, radios, press } = setup();
        host.options.set([OPTIONS[0], { ...OPTIONS[1], disabled: true }, OPTIONS[2]]);
        fixture.detectChanges();
        radios()[0]?.focus();
        press("ArrowRight");
        expect(host.value()).toBe("CASH");
        expect(radios()[1]?.disabled).toBe(true);
    });

    it("deshabilitado por completo no cambia con clic ni deja enfocar", () => {
        const { fixture, host, el, radios } = setup();
        host.disabled.set(true);
        fixture.detectChanges();
        radios()[1]?.click();
        expect(host.value()).toBe("DEBIT");
        expect(radios().every((radio) => radio.disabled)).toBe(true);
        expect(query(el, "[role='radiogroup']").getAttribute("aria-disabled")).toBe("true");
    });

    it("se enlaza con Signal Forms como control de valor", () => {
        const fixture = TestBed.createComponent(FormHostComponent);
        fixture.detectChanges();
        const radios = [
            ...(fixture.nativeElement as HTMLElement).querySelectorAll<HTMLButtonElement>("[role='radio']"),
        ];
        expect(radios.map((radio) => radio.getAttribute("aria-checked"))).toEqual(["false", "true", "false"]);
        radios[0]?.click();
        fixture.detectChanges();
        expect(fixture.componentInstance.model().type).toBe("DEBIT");
    });

    it("en forma de píldora no dibuja el indicador y la opción activa lleva superficie y sombra", () => {
        const fixture = TestBed.createComponent(PillHostComponent);
        document.body.append(fixture.nativeElement as HTMLElement);
        fixture.detectChanges();
        const el = fixture.nativeElement as HTMLElement;
        const group = query(el, "[role='radiogroup']");
        expect(group.className).toContain("rounded-full");
        expect(group.style.gridTemplateColumns).toBe("repeat(2, minmax(0px, 1fr))");
        expect(el.querySelector("[data-testid='segment-indicator']")).toBeNull();
        const [first, second] = [...el.querySelectorAll<HTMLButtonElement>("[role='radio']")];
        expect(first.className).toContain("bg-surface");
        expect(first.className).toContain("shadow-sm");
        expect(second.className).not.toContain("shadow-sm");
        second.click();
        fixture.detectChanges();
        expect(second.className).toContain("shadow-sm");
        expect(first.className).not.toContain("shadow-sm");
    });
});

describe("SegmentedControlComponent en caja", () => {
    it("F46: la opción activa lleva superficie y sombra, sin indicador deslizante", () => {
        const fixture = TestBed.createComponent(SegmentedControlComponent);
        fixture.componentRef.setInput("label", "Tipo de periodo");
        fixture.componentRef.setInput("options", OPTIONS.slice(0, 2));
        fixture.componentRef.setInput("boxed", true);
        fixture.componentRef.setInput("value", "DEBIT");
        fixture.detectChanges();
        const el = fixture.nativeElement as HTMLElement;
        const first = query(el, "[role='radio']");
        expect(first.classList.contains("shadow-sm")).toBe(true);
        expect(first.classList.contains("rounded-md")).toBe(true);
        expect(query(el, "[role='radiogroup']").classList.contains("rounded-lg")).toBe(true);
        expect(el.querySelector("[data-testid='segment-indicator']")).toBeNull();
    });
});
