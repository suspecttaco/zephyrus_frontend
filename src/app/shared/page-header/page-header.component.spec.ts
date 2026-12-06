import { Component, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { query } from "@app/testing/dom";
import { PageHeaderComponent } from "./page-header.component";

@Component({
    imports: [PageHeaderComponent],
    template: `
        <zx-page-header [title]="'Perfil'" [subtitle]="subtitle()">
            @if (actions()) {
                <button zxPageActions type="button">Acción</button>
            }
        </zx-page-header>
    `,
})
class HostComponent {
    readonly subtitle = signal<string | undefined>(undefined);
    readonly actions = signal(false);
}

describe("PageHeaderComponent", () => {
    it("muestra el h1 con las clases tipográficas y sin subtítulo ni acciones por defecto", () => {
        const fixture = TestBed.createComponent(HostComponent);
        fixture.detectChanges();
        const root = fixture.nativeElement as HTMLElement;
        const h1 = query(root, "h1");
        expect(h1.textContent.trim()).toBe("Perfil");
        expect(h1.className).toContain("font-headline");
        expect(h1.className).toContain("lg:text-headline-lg");
        expect(root.querySelector("p")).toBeNull();
        expect(root.querySelector("button")).toBeNull();
    });

    it("muestra el subtítulo y proyecta las acciones", () => {
        const fixture = TestBed.createComponent(HostComponent);
        fixture.componentInstance.subtitle.set("Tu cuenta");
        fixture.componentInstance.actions.set(true);
        fixture.detectChanges();
        const root = fixture.nativeElement as HTMLElement;
        expect(query(root, "p").textContent.trim()).toBe("Tu cuenta");
        expect(query(root, "p").className).toContain("text-on-surface-variant");
        expect(query(root, "button").textContent.trim()).toBe("Acción");
    });
});
