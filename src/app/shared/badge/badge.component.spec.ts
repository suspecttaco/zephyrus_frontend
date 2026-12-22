import { Component, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { query } from "@app/testing/dom";
import { BadgeComponent, type BadgeTone } from "./badge.component";

@Component({
    imports: [BadgeComponent],
    template: `<zx-badge [tone]="tone()" [icon]="icon()" [compact]="compact()">En 3 días</zx-badge>`,
})
class HostComponent {
    readonly tone = signal<BadgeTone>("neutral");
    readonly icon = signal<string | undefined>("schedule");
    readonly compact = signal(false);
}

function setup() {
    const fixture = TestBed.createComponent(HostComponent);
    fixture.detectChanges();
    return {
        fixture,
        host: fixture.componentInstance,
        badge: () => query(fixture.nativeElement as HTMLElement, "zx-badge"),
    };
}

describe("BadgeComponent", () => {
    it("entra con zx-surface-in y transiciona el color al cambiar de tono", () => {
        const { badge } = setup();
        expect(badge().classList.contains("zx-surface-in")).toBe(true);
        expect(badge().classList.contains("transition-colors")).toBe(true);
    });

    it("muestra el texto visible y oculta el icono a los lectores de pantalla", () => {
        const { badge } = setup();
        expect(badge().textContent.replace("schedule", "").trim()).toBe("En 3 días");
        expect(query(badge(), ".material-symbols-outlined").getAttribute("aria-hidden")).toBe("true");
        expect(query(badge(), ".material-symbols-outlined").textContent).toBe("schedule");
    });

    it("sin icono no dibuja el glifo", () => {
        const { fixture, host, badge } = setup();
        host.icon.set(undefined);
        fixture.detectChanges();
        expect(badge().querySelector(".material-symbols-outlined")).toBeNull();
    });

    it.each([
        ["neutral", "bg-surface-container", "text-on-surface"],
        ["info", "bg-surface-container-low", "text-primary"],
        ["warning", "bg-warning-container", "text-on-warning-container"],
        ["success", "bg-success-container", "text-on-success-container"],
        ["error", "bg-error-container", "text-on-error-container"],
    ] as const)("tono %s aplica %s y %s", (tone, background, color) => {
        const { fixture, host, badge } = setup();
        host.tone.set(tone);
        fixture.detectChanges();
        expect(badge().classList.contains(background)).toBe(true);
        expect(badge().classList.contains(color)).toBe(true);
        expect(badge().classList.contains("rounded-full")).toBe(true);
    });

    it("por defecto mide label-md con icono body-md y neutro en on-surface", () => {
        const { badge } = setup();
        expect(badge().classList.contains("text-label-md")).toBe(true);
        expect(badge().classList.contains("text-on-surface")).toBe(true);
        expect(query(badge(), ".material-symbols-outlined").classList.contains("text-body-md")).toBe(true);
    });

    it("compacto calca el mockup: label-sm, icono de 14 px y neutro en on-surface-variant", () => {
        const { fixture, host, badge } = setup();
        host.compact.set(true);
        fixture.detectChanges();
        expect(badge().classList.contains("text-label-sm")).toBe(true);
        expect(badge().classList.contains("text-label-md")).toBe(false);
        expect(badge().classList.contains("text-on-surface-variant")).toBe(true);
        expect(badge().classList.contains("text-on-surface")).toBe(false);
        expect(query(badge(), ".material-symbols-outlined").classList.contains("text-[14px]")).toBe(true);
    });

    it("compacto conserva los tonos con color propio", () => {
        const { fixture, host, badge } = setup();
        host.compact.set(true);
        host.tone.set("success");
        fixture.detectChanges();
        expect(badge().classList.contains("text-on-success-container")).toBe(true);
    });
});
