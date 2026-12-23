import { signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { provideRouter } from "@angular/router";
import { ActiveGroup } from "@app/core/groups";
import { query } from "@app/testing/dom";
import { BackToGroupComponent } from "./back-to-group.component";

function render(id: string | null) {
    TestBed.configureTestingModule({
        providers: [provideRouter([]), { provide: ActiveGroup, useValue: { activeId: signal(id) } }],
    });
    const fixture = TestBed.createComponent(BackToGroupComponent);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
}

describe("BackToGroupComponent", () => {
    it("enlaza al panel del grupo activo con el estilo de los «Volver a …» y solo desde 768 px", () => {
        const el = render("g-1");
        const link = query(el, "[data-testid='back-to-group']");
        expect(link.getAttribute("href")).toBe("/grupo/g-1");
        expect(link.textContent.replace(/\s+/g, " ").trim()).toMatch(/^arrow_back\s*Volver al grupo$/);
        expect(link.classList.contains("min-h-10")).toBe(true);
        expect(link.classList.contains("text-label-lg")).toBe(true);
        expect(el.classList.contains("max-md:hidden")).toBe(true);
    });

    it("sin grupo activo enlaza a /grupo", () => {
        expect(query(render(null), "[data-testid='back-to-group']").getAttribute("href")).toBe("/grupo");
    });
});
