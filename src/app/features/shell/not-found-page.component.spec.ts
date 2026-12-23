import { TestBed } from "@angular/core/testing";
import { provideRouter } from "@angular/router";
import { NotFoundPageComponent } from "./not-found-page.component";
import { query } from "@app/testing/dom";

describe("NotFoundPageComponent", () => {
    it("muestra el icono, el título, el mensaje y un enlace «Ir al inicio» con aspecto de botón primario a /", () => {
        TestBed.configureTestingModule({ providers: [provideRouter([])] });
        const fixture = TestBed.createComponent(NotFoundPageComponent);
        fixture.detectChanges();
        const el = fixture.nativeElement as HTMLElement;
        expect(el.querySelector(".material-symbols-outlined")?.textContent).toBe("search_off");
        expect(el.querySelector("h1")?.textContent.trim()).toBe("No encontramos esta página");
        expect(el.querySelector("p")?.textContent.trim()).toBe("La dirección no existe o ya no está disponible.");
        const link = query(el, "a");
        expect(link.textContent.trim()).toBe("Ir al inicio");
        expect(link.getAttribute("href")).toBe("/");
        expect(link.classList.contains("bg-primary")).toBe(true);
        expect(link.classList.contains("rounded-full")).toBe(true);
        expect(query(el, "section").classList.contains("max-w-lg")).toBe(true);
        expect(link.classList.contains("min-h-11")).toBe(true);
        expect(el.querySelector("button")).toBeNull();
    });
});
