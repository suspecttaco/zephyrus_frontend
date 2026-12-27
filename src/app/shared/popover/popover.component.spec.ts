import { ApplicationRef, Component, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { PopoverComponent } from "./popover.component";

@Component({
    imports: [PopoverComponent],
    template: `
        <button #trigger type="button" id="trigger" (click)="open.set(!open())">Abrir</button>
        <button type="button" id="elsewhere">Otro</button>
        <zx-popover
            [(open)]="open"
            [origin]="trigger"
            label="Panel de prueba"
            [focusTarget]="focusTarget()"
            [roomy]="roomy()"
        >
            <a href="#uno" id="first-link" [attr.tabindex]="skipFirst() ? -1 : null">Uno</a>
            <button type="button" id="second">Dos</button>
        </zx-popover>
    `,
})
class HostComponent {
    readonly open = signal(false);
    readonly focusTarget = signal<"panel" | "first">("panel");
    readonly roomy = signal(false);
    readonly skipFirst = signal(false);
}

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function setup() {
    const fixture = TestBed.createComponent(HostComponent);
    document.body.append(fixture.nativeElement as HTMLElement);
    fixture.detectChanges();
    const app = TestBed.inject(ApplicationRef);
    const flush = async () => {
        app.tick();
        await wait(0);
        app.tick();
    };
    const trigger = document.getElementById("trigger") as HTMLButtonElement;
    return { fixture, host: fixture.componentInstance, trigger, flush };
}

const panel = () => document.querySelector<HTMLElement>("[data-popover-panel]");

describe("PopoverComponent", () => {
    afterEach(() => {
        document.querySelectorAll(".cdk-overlay-container").forEach((node) => {
            node.replaceChildren();
        });
    });

    it("cerrado no hay panel y el disparador anuncia aria-expanded=false", async () => {
        const { trigger, flush } = setup();
        await flush();
        expect(panel()).toBeNull();
        expect(trigger.getAttribute("aria-expanded")).toBe("false");
    });

    it("abrir pinta el panel con role=dialog y aria-label, marca aria-expanded y enfoca el panel", async () => {
        const { host, trigger, flush } = setup();
        trigger.focus();
        trigger.click();
        await flush();
        const element = panel();
        expect(element).not.toBeNull();
        expect(element?.getAttribute("role")).toBe("dialog");
        expect(element?.getAttribute("aria-label")).toBe("Panel de prueba");
        expect(element?.getAttribute("tabindex")).toBe("-1");
        expect(trigger.getAttribute("aria-expanded")).toBe("true");
        expect(host.open()).toBe(true);
        expect(document.activeElement).toBe(element);
    });

    it("con focusTarget=first el foco entra al primer elemento enfocable", async () => {
        const { host, trigger, flush } = setup();
        host.focusTarget.set("first");
        trigger.click();
        await flush();
        expect(document.activeElement?.id).toBe("first-link");
    });

    it("con focusTarget=first salta los elementos fuera del orden de tabulación", async () => {
        const { host, trigger, flush } = setup();
        host.focusTarget.set("first");
        host.skipFirst.set(true);
        await flush();
        trigger.click();
        await flush();
        expect(document.activeElement?.id).toBe("second");
    });

    it("el panel es compacto salvo con roomy, que usa las medidas amplias", async () => {
        const { host, trigger, flush } = setup();
        trigger.click();
        await flush();
        expect(panel()?.classList.contains("rounded")).toBe(true);
        expect(panel()?.classList.contains("p-gutter-sm")).toBe(true);
        host.roomy.set(true);
        await flush();
        expect(panel()?.classList.contains("rounded-lg")).toBe(true);
        expect(panel()?.classList.contains("p-gutter-md")).toBe(true);
        expect(panel()?.classList.contains("p-gutter-sm")).toBe(false);
    });

    it("Escape cierra, quita el panel tras la salida y devuelve el foco al disparador", async () => {
        const { host, trigger, flush } = setup();
        trigger.focus();
        trigger.click();
        await flush();
        panel()?.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
        await flush();
        expect(host.open()).toBe(false);
        expect(trigger.getAttribute("aria-expanded")).toBe("false");
        expect(document.activeElement).toBe(trigger);
        await wait(250);
        await flush();
        expect(panel()).toBeNull();
    });

    it("un clic fuera cierra; un clic en el propio disparador no lo cierra por su cuenta (lo alterna él)", async () => {
        const { host, trigger, flush } = setup();
        trigger.click();
        await flush();
        document.getElementById("elsewhere")?.click();
        await flush();
        expect(host.open()).toBe(false);
        trigger.click();
        await flush();
        expect(host.open()).toBe(true);
        trigger.click();
        await flush();
        expect(host.open()).toBe(false);
    });

    it("volver a abrir durante la salida mantiene el panel", async () => {
        const { host, trigger, flush } = setup();
        trigger.click();
        await flush();
        trigger.click();
        await flush();
        trigger.click();
        await flush();
        await wait(250);
        await flush();
        expect(host.open()).toBe(true);
        expect(panel()).not.toBeNull();
    });
});
