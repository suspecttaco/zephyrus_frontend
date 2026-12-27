import { Component, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import type { Palette } from "@app/core/theme";
import { PalettePickerComponent } from "./palette-picker.component";

const NAMES = ["Bosque y Ámbar", "Marino y Terracota", "Arcilla y Salvia", "Ciruela y Turquesa"];
const DESCRIPTIONS = [
    "Pulso editorial (por defecto)",
    "Sobrio y financiero",
    "Cálido y orgánico",
    "Contemporáneo y nítido",
];

@Component({
    imports: [PalettePickerComponent],
    template: `<zx-palette-picker [variant]="variant" [selected]="selected()" (choose)="choose($event)" />`,
})
class HostComponent {
    variant: "compact" | "cards" = "compact";
    readonly selected = signal<Palette>("bosque");
    readonly chosen: Palette[] = [];

    choose(palette: Palette): void {
        this.chosen.push(palette);
        this.selected.set(palette);
    }
}

function setup(variant: "compact" | "cards") {
    const fixture = TestBed.createComponent(HostComponent);
    fixture.componentInstance.variant = variant;
    document.body.append(fixture.nativeElement as HTMLElement);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    const radios = () => [...el.querySelectorAll<HTMLButtonElement>("[role='radio']")];
    return {
        el,
        host: fixture.componentInstance,
        radios,
        press(index: number, key: string) {
            const event = new KeyboardEvent("keydown", { key, cancelable: true });
            radios()[index].dispatchEvent(event);
            fixture.detectChanges();
            return event;
        },
        click(index: number) {
            radios()[index].click();
            fixture.detectChanges();
        },
        checked: () => radios().map((radio) => radio.getAttribute("aria-checked")),
        stops: () => radios().map((radio) => radio.tabIndex),
    };
}

afterEach(() => {
    document.body.replaceChildren();
});

describe.each(["compact", "cards"] as const)("PalettePickerComponent %s (F61 R10)", (variant) => {
    it("es un radiogroup con nombre, cuatro opciones nombradas y una sola parada de tabulación", () => {
        const picker = setup(variant);
        expect(picker.el.querySelector("[role='radiogroup']")?.getAttribute("aria-label")).toBe(
            variant === "compact" ? "Paleta de colores" : "Seleccionar paleta de colores",
        );
        expect(picker.radios()).toHaveLength(4);
        expect(picker.checked()).toEqual(["true", "false", "false", "false"]);
        expect(picker.stops()).toEqual([0, -1, -1, -1]);
        expect(picker.radios().map((radio) => radio.getAttribute("data-palette-option"))).toEqual([
            "bosque",
            "marino",
            "arcilla",
            "ciruela",
        ]);
    });

    it("flechas, Inicio y Fin eligen, mueven el foco y dan la vuelta", () => {
        const picker = setup(variant);
        for (const [from, key, to] of [
            [0, "ArrowRight", 1],
            [1, "ArrowDown", 2],
            [2, "ArrowLeft", 1],
            [1, "ArrowUp", 0],
            [0, "ArrowLeft", 3],
            [3, "ArrowRight", 0],
            [0, "End", 3],
            [3, "Home", 0],
        ] as const) {
            expect(picker.press(from, key).defaultPrevented).toBe(true);
            expect(document.activeElement).toBe(picker.radios()[to]);
            expect(picker.checked().indexOf("true")).toBe(to);
            expect(picker.stops().indexOf(0)).toBe(to);
        }
        expect(picker.press(0, "Tab").defaultPrevented).toBe(false);
    });

    it("elegir la activa no emite", () => {
        const picker = setup(variant);
        picker.click(0);
        picker.press(0, "Home");
        expect(picker.host.chosen).toEqual([]);
        picker.click(2);
        expect(picker.host.chosen).toEqual(["arcilla"]);
    });

    it("las muestras salen de las variables del modo activo", () => {
        const picker = setup(variant);
        const colors = [...picker.radios()[1].querySelectorAll<HTMLElement>("[style]")].map(
            (node) => node.style.backgroundColor,
        );
        expect(colors).toEqual(["var(--zx-swatch-marino-1)", "var(--zx-swatch-marino-2)"]);
    });
});

describe("PalettePickerComponent: textos por variante", () => {
    it("el menú muestra «Paleta», el nombre activo y nombra cada muestra con aria-label y title", () => {
        const picker = setup("compact");
        expect(picker.el.textContent).toContain("Paleta");
        expect(picker.el.querySelector("[data-testid='palette-name']")?.textContent.trim()).toBe(NAMES[0]);
        expect(picker.radios().map((radio) => radio.getAttribute("aria-label"))).toEqual(NAMES);
        expect(picker.radios().map((radio) => radio.getAttribute("title"))).toEqual(NAMES);
    });

    it("el perfil muestra título, ayuda, nombre y descripción de cada tarjeta y marca solo la activa", () => {
        const picker = setup("cards");
        expect(picker.el.textContent).toContain("Paleta de colores");
        expect(picker.el.textContent).toContain(
            "Elige la combinación visual que prefieras; funciona en modo claro y oscuro.",
        );
        picker.radios().forEach((radio, index) => {
            expect(radio.textContent).toContain(NAMES[index]);
            expect(radio.textContent).toContain(DESCRIPTIONS[index]);
            expect(radio.querySelector(".zxpp-check")?.getAttribute("aria-hidden")).toBe("true");
        });
    });
});
