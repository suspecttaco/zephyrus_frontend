import { Component, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { ButtonComponent, buttonClasses, type ButtonVariant } from "./button.component";
import { queryButton } from "@app/testing/dom";

@Component({
    imports: [ButtonComponent],
    template: `
        <button
            zxButton
            type="button"
            [variant]="variant()"
            [loading]="loading()"
            [blocked]="blocked()"
            loadingLabel="Entrando…"
            [disabled]="disabled()"
            (click)="clicks.set(clicks() + 1)"
        >
            Entrar
        </button>
    `,
})
class HostComponent {
    readonly variant = signal<ButtonVariant>("primary");
    readonly loading = signal(false);
    readonly blocked = signal(false);
    readonly disabled = signal(false);
    readonly clicks = signal(0);
}

function setup() {
    const fixture = TestBed.createComponent(HostComponent);
    fixture.detectChanges();
    const button = queryButton(fixture.nativeElement as HTMLElement, "button");
    return { fixture, host: fixture.componentInstance, button };
}

describe("ButtonComponent", () => {
    it("primario: tokens, objetivo de 44 px y texto proyectado", () => {
        const { button } = setup();
        expect(button.classList.contains("bg-primary")).toBe(true);
        expect(button.classList.contains("text-on-primary")).toBe(true);
        expect(button.classList.contains("min-h-11")).toBe(true);
        expect(button.textContent.trim()).toBe("Entrar");
        expect(button.hasAttribute("aria-busy")).toBe(false);
        expect(button.className).not.toMatch(/light-|dark-/);
    });

    it("secundario: superficie con borde", () => {
        const { fixture, host, button } = setup();
        host.variant.set("secondary");
        fixture.detectChanges();
        expect(button.classList.contains("bg-surface")).toBe(true);
        expect(button.classList.contains("border-outline-variant")).toBe(true);
        expect(button.classList.contains("bg-primary")).toBe(false);
    });

    it("destructivo: tokens de error y pulsación con escala anulada con movimiento reducido", () => {
        const { fixture, host, button } = setup();
        host.variant.set("destructive");
        fixture.detectChanges();
        expect(button.classList.contains("bg-error")).toBe(true);
        expect(button.classList.contains("text-on-error")).toBe(true);
        expect(button.classList.contains("bg-primary")).toBe(false);
        expect(button.classList.contains("active:scale-[0.98]")).toBe(true);
        expect(button.classList.contains("motion-reduce:active:scale-100")).toBe(true);
    });

    it("buttonClasses devuelve las mismas clases para un enlace con aspecto de botón", () => {
        expect(buttonClasses("primary")).toContain("bg-primary");
    });

    it("el hover del primario oscurece con opacidad y no invierte el contraste con primary-container", () => {
        const classes = buttonClasses("primary");
        expect(classes).toContain("hover:opacity-95");
        expect(classes).not.toContain("primary-container");
        expect(classes).toContain("transition-[color,background-color,border-color,opacity]");
        expect(buttonClasses("primary")).toContain("min-h-11");
        expect(buttonClasses("destructive")).toContain("bg-error");
        expect(buttonClasses()).toBe(buttonClasses("primary"));
    });

    it("destructivo bloqueado conserva el clic bloqueado", () => {
        const { fixture, host, button } = setup();
        host.variant.set("destructive");
        host.blocked.set(true);
        fixture.detectChanges();
        button.click();
        expect(host.clicks()).toBe(0);
        expect(button.classList.contains("bg-error")).toBe(false);
    });

    it("deshabilitado: atributo nativo, estilo apagado y sin clics", () => {
        const { fixture, host, button } = setup();
        host.disabled.set(true);
        fixture.detectChanges();
        expect(button.disabled).toBe(true);
        expect(button.classList.contains("disabled:bg-surface-container")).toBe(true);
        button.click();
        expect(host.clicks()).toBe(0);
    });

    it("cargando: aria-busy, aria-disabled, texto de carga, icono girando y el clic no se emite", () => {
        const { fixture, host, button } = setup();
        host.loading.set(true);
        fixture.detectChanges();
        expect(button.getAttribute("aria-busy")).toBe("true");
        expect(button.getAttribute("aria-disabled")).toBe("true");
        expect(button.querySelector("span:not(.material-symbols-outlined)")?.textContent).toBe("Entrando…");
        expect(button.querySelector(".animate-spin")?.textContent).toBe("progress_activity");
        expect(button.querySelector(".animate-spin")?.getAttribute("aria-hidden")).toBe("true");
        expect(button.classList.contains("pointer-events-none")).toBe(true);
        button.click();
        expect(host.clicks()).toBe(0);
        host.loading.set(false);
        fixture.detectChanges();
        button.click();
        expect(host.clicks()).toBe(1);
        expect(button.hasAttribute("aria-busy")).toBe(false);
    });

    it("bloqueado: aria-disabled sin deshabilitar el elemento y sin clics", () => {
        const { fixture, host, button } = setup();
        host.blocked.set(true);
        fixture.detectChanges();
        expect(button.getAttribute("aria-disabled")).toBe("true");
        expect(button.disabled).toBe(false);
        expect(button.hasAttribute("aria-busy")).toBe(false);
        button.click();
        expect(host.clicks()).toBe(0);
    });

    it("conserva el foco al pasar a cargando", () => {
        const { fixture, host, button } = setup();
        document.body.append(fixture.nativeElement as HTMLElement);
        button.focus();
        host.loading.set(true);
        fixture.detectChanges();
        expect(document.activeElement).toBe(button);
        (fixture.nativeElement as HTMLElement).remove();
    });
});
