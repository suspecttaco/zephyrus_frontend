import { Component, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { query } from "@app/testing/dom";
import { CardDirective } from "./card.directive";

@Component({
    imports: [CardDirective],
    template: `<article zxCard [interactive]="interactive()">Contenido</article>`,
})
class HostComponent {
    readonly interactive = signal(false);
}

describe("CardDirective", () => {
    it("aplica superficie, borde, radio y relleno con tokens", () => {
        const fixture = TestBed.createComponent(HostComponent);
        fixture.detectChanges();
        const card = query(fixture.nativeElement as HTMLElement, "article");
        for (const name of ["bg-surface", "border", "border-outline-variant", "rounded", "p-gutter-lg"]) {
            expect(card.classList.contains(name)).toBe(true);
        }
        expect(card.classList.contains("hover:border-primary")).toBe(false);
    });

    it("interactive añade hover, foco visible y transición de estado", () => {
        const fixture = TestBed.createComponent(HostComponent);
        fixture.componentInstance.interactive.set(true);
        fixture.detectChanges();
        const card = query(fixture.nativeElement as HTMLElement, "article");
        for (const name of [
            "hover:border-primary",
            "focus-visible:ring-2",
            "transition-colors",
            "duration-state-change",
        ]) {
            expect(card.classList.contains(name)).toBe(true);
        }
    });
});
