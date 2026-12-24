import { Component, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { ChipGroupComponent, type ChipOption } from "./chip-group.component";

const OPTIONS: ChipOption[] = [
    { value: "", label: "Todos" },
    { value: "INCOME", label: "Ingresos" },
    { value: "EXPENSE", label: "Egresos" },
];

@Component({
    imports: [ChipGroupComponent],
    template: `<zx-chip-group label="Tipo de movimiento" [options]="options" [(value)]="value" />`,
})
class HostComponent {
    readonly options = OPTIONS;
    readonly value = signal("");
}

function setup() {
    const fixture = TestBed.createComponent(HostComponent);
    document.body.append(fixture.nativeElement as HTMLElement);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    const chips = () => [...el.querySelectorAll<HTMLButtonElement>("button")];
    return {
        fixture,
        host: fixture.componentInstance,
        el,
        chips,
        pressed: () => chips().map((chip) => chip.getAttribute("aria-pressed")),
        key: (key: string, target: HTMLElement) => {
            const event = new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true });
            target.dispatchEvent(event);
            fixture.detectChanges();
            return event;
        },
    };
}

afterEach(() => {
    document.body.replaceChildren();
});

describe("ChipGroupComponent", () => {
    it("es un grupo con nombre, un chip por opción y solo uno con aria-pressed true", () => {
        const { el, chips, pressed } = setup();
        expect(el.querySelector("[role='group']")?.getAttribute("aria-label")).toBe("Tipo de movimiento");
        expect(chips().map((chip) => chip.textContent.trim())).toEqual(["Todos", "Ingresos", "Egresos"]);
        expect(pressed()).toEqual(["true", "false", "false"]);
    });

    it("cada chip mide 44 px y anima color con el token de cambio de estado", () => {
        const { chips } = setup();
        for (const chip of chips()) {
            expect(chip.classList.contains("min-h-11")).toBe(true);
            expect(chip.classList.contains("transition-colors")).toBe(true);
            expect(chip.classList.contains("duration-state-change")).toBe(true);
        }
    });

    it("al pulsar un chip lo marca y desmarca el anterior", () => {
        const { fixture, host, chips, pressed } = setup();
        chips()[2]?.click();
        fixture.detectChanges();
        expect(host.value()).toBe("EXPENSE");
        expect(pressed()).toEqual(["false", "false", "true"]);
    });

    it("las flechas mueven el foco sin cambiar la selección y dan la vuelta", () => {
        const { host, chips, key } = setup();
        const [first, second, third] = chips() as unknown as [HTMLElement, HTMLElement, HTMLElement];
        first.focus();
        expect(key("ArrowRight", first).defaultPrevented).toBe(true);
        expect(document.activeElement).toBe(second);
        key("ArrowLeft", second);
        key("ArrowLeft", first);
        expect(document.activeElement).toBe(third);
        expect(host.value()).toBe("");
    });

    it("solo el chip activo entra en el orden de tabulación", () => {
        const { fixture, host, chips } = setup();
        expect(chips().map((chip) => chip.tabIndex)).toEqual([0, -1, -1]);
        host.value.set("INCOME");
        fixture.detectChanges();
        expect(chips().map((chip) => chip.tabIndex)).toEqual([-1, 0, -1]);
    });

    it("Enter y espacio activan el botón nativo (click) y otras teclas no se interceptan", () => {
        const { chips, key } = setup();
        const chip = chips()[1] as HTMLElement;
        expect(key("a", chip).defaultPrevented).toBe(false);
        expect(chip.tagName).toBe("BUTTON");
        expect(chip.getAttribute("type")).toBe("button");
    });
});

@Component({
    imports: [ChipGroupComponent],
    template: `<zx-chip-group label="Estado" value="" [soft]="true" [options]="options" />`,
})
class SoftHostComponent {
    readonly options = OPTIONS;
}

describe("ChipGroupComponent suave", () => {
    it("pinta el activo en primary-container y conserva aria-pressed", () => {
        const fixture = TestBed.createComponent(SoftHostComponent);
        fixture.detectChanges();
        const [active, idle] = [...(fixture.nativeElement as HTMLElement).querySelectorAll("button")];
        expect(active.getAttribute("aria-pressed")).toBe("true");
        expect(active.className).toContain("bg-primary-container");
        expect(idle.className).toContain("text-on-surface-variant");
        expect(idle.className).not.toContain("bg-primary-container");
    });
});

describe("ChipGroupComponent sólido", () => {
    it("F46: el activo va en `primary`, con texto label-md y 40 px en escritorio", () => {
        const fixture = TestBed.createComponent(ChipGroupComponent);
        fixture.componentRef.setInput("label", "Periodo");
        fixture.componentRef.setInput("options", OPTIONS);
        fixture.componentRef.setInput("solid", true);
        fixture.componentRef.setInput("value", "INCOME");
        fixture.detectChanges();
        const chips = [...(fixture.nativeElement as HTMLElement).querySelectorAll("button")];
        expect(chips[1]?.classList.contains("bg-primary")).toBe(true);
        expect(chips[0]?.classList.contains("text-on-surface-variant")).toBe(true);
        for (const name of ["text-label-md", "min-h-11", "md:min-h-10"]) {
            expect(chips[0]?.classList.contains(name), name).toBe(true);
        }
    });
});

describe("ChipGroupComponent: pulsaciones", () => {
    it("`pressed` avisa también al pulsar el chip ya activo", () => {
        const fixture = TestBed.createComponent(ChipGroupComponent);
        fixture.componentRef.setInput("label", "Periodo");
        fixture.componentRef.setInput("options", OPTIONS);
        fixture.componentRef.setInput("value", "INCOME");
        fixture.detectChanges();
        const pressed: string[] = [];
        fixture.componentInstance.pressed.subscribe((value) => pressed.push(value));
        const chips = (fixture.nativeElement as HTMLElement).querySelectorAll("button");
        chips[1].click();
        chips[2].click();
        expect(pressed).toEqual(["INCOME", "EXPENSE"]);
    });
});
