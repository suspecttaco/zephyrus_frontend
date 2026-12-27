import { ApplicationRef, Component, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { query } from "@app/testing/dom";
import { ThemeChoiceComponent } from "./theme-choice.component";

@Component({
    imports: [ThemeChoiceComponent],
    template: `<zx-theme-choice [dark]="dark()" (choose)="pick($event)" />`,
})
class HostComponent {
    readonly dark = signal(false);
    readonly picks: boolean[] = [];

    pick(dark: boolean): void {
        this.picks.push(dark);
        this.dark.set(dark);
    }
}

function setup() {
    const fixture = TestBed.createComponent(HostComponent);
    document.body.append(fixture.nativeElement as HTMLElement);
    const root = fixture.nativeElement as HTMLElement;
    fixture.detectChanges();
    const radios = [...root.querySelectorAll<HTMLButtonElement>("[role='radio']")];
    radios.forEach((radio, index) => {
        Object.defineProperty(radio, "offsetLeft", { value: [3, 56][index] });
        Object.defineProperty(radio, "offsetWidth", { value: [53, 64][index], configurable: true });
    });
    const app = TestBed.inject(ApplicationRef);
    const flush = () => {
        app.tick();
        app.tick();
    };
    const press = (radio: HTMLButtonElement, key: string) => {
        radio.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }));
        flush();
    };
    const checked = () => radios.map((radio) => radio.getAttribute("aria-checked"));
    return { root, host: fixture.componentInstance, radios, flush, press, checked };
}

describe("ThemeChoiceComponent", () => {
    afterEach(() => {
        document.body.replaceChildren();
    });

    it("es un radiogroup «Modo de tema» con «Claro» y «Oscuro» y una sola parada de tabulación", () => {
        const { root, radios, checked } = setup();
        expect(query(root, "[role='radiogroup']").getAttribute("aria-label")).toBe("Modo de tema");
        expect(radios.map((radio) => radio.textContent.trim())).toEqual(["Claro", "Oscuro"]);
        expect(checked()).toEqual(["true", "false"]);
        expect(radios.map((radio) => radio.tabIndex)).toEqual([0, -1]);
    });

    it("al elegir emite el valor y el indicador se mueve a la opción elegida", () => {
        const { root, host, radios, flush, checked } = setup();
        radios[1].click();
        flush();
        expect(host.picks).toEqual([true]);
        expect(checked()).toEqual(["false", "true"]);
        const thumb = query(root, "[data-testid='theme-thumb']");
        expect(thumb.style.translate).toBe("56px");
        expect(thumb.style.width).toBe("64px");
    });

    it("elegir la opción ya marcada también la confirma", () => {
        const { host, radios, flush } = setup();
        radios[0].click();
        flush();
        expect(host.picks).toEqual([false]);
    });

    it.each([
        ["ArrowRight", false, true],
        ["ArrowDown", false, true],
        ["ArrowLeft", false, true],
        ["ArrowUp", true, false],
        ["End", false, true],
        ["Home", true, false],
    ])("la tecla %s desde oscuro=%s deja oscuro=%s y lleva el foco", (key, from, to) => {
        const { host, radios, flush, press, checked } = setup();
        host.dark.set(from);
        flush();
        press(radios[from ? 1 : 0], key);
        expect(host.picks).toEqual([to]);
        expect(checked()).toEqual([String(!to), String(to)]);
        expect(document.activeElement).toBe(radios[to ? 1 : 0]);
    });

    it("el indicador se coloca cuando el panel lo muestra y se retira al perder la caja", () => {
        const observers: (() => void)[] = [];
        const observe = vi.fn();
        const disconnect = vi.fn();
        vi.stubGlobal(
            "ResizeObserver",
            class {
                constructor(callback: () => void) {
                    observers.push(callback);
                }
                observe = observe;
                disconnect = disconnect;
            },
        );
        const measure = () => {
            observers.forEach((callback) => {
                callback();
            });
        };
        const { root, radios, flush } = setup();
        const thumb = () => root.querySelector<HTMLElement>("[data-testid='theme-thumb']");
        const group = query(root, "[role='radiogroup']");
        let shown = true;
        Object.defineProperty(group, "offsetWidth", { get: () => (shown ? 123 : 0) });
        Object.defineProperty(radios[0], "offsetWidth", { get: () => (shown ? 53 : 0) });
        measure();
        flush();
        expect(thumb()?.style.width).toBe("53px");
        shown = false;
        measure();
        flush();
        expect(thumb()).toBeNull();
        TestBed.resetTestingModule();
        expect(disconnect).toHaveBeenCalled();
        vi.unstubAllGlobals();
    });

    it("Inicio sobre «Claro» no vuelve a emitir", () => {
        const { host, radios, press } = setup();
        press(radios[0], "Home");
        expect(host.picks).toEqual([]);
    });
});
