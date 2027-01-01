import { TestBed } from "@angular/core/testing";
import { NOW, TIME_ZONE } from "../format/clock";
import { ReleaseNoteBodyComponent } from "./release-note-body.component";

function render(text: string, level: 2 | 3 = 3) {
    TestBed.configureTestingModule({
        providers: [
            { provide: NOW, useValue: () => new Date("2027-01-01T18:00:00Z") },
            { provide: TIME_ZONE, useValue: "America/Mexico_City" },
        ],
    });
    const fixture = TestBed.createComponent(ReleaseNoteBodyComponent);
    fixture.componentRef.setInput("date", "2026-12-25");
    fixture.componentRef.setInput("text", text);
    fixture.componentRef.setInput("level", level);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
}

describe("ReleaseNoteBodyComponent", () => {
    it("la fecha es el encabezado, en el formato del usuario y sin números de versión (R2, R3)", () => {
        const el = render("Cambios");
        expect(el.querySelector("h3")?.textContent).toBe("25 dic 2026");
        expect(el.textContent).not.toMatch(/versi[oó]n|v\d/i);
    });

    it("en el historial el encabezado es de nivel 2", () => {
        const el = render("Cambios", 2);
        expect(el.querySelector("h2")?.textContent).toBe("25 dic 2026");
        expect(el.querySelector("h3")).toBeNull();
    });

    it("el HTML y los enlaces se ven como texto (R3)", () => {
        const literal = "<img src=x onerror=alert(1)> <b>negrita</b> https://example.com [a](b)";
        const el = render(literal);
        expect(el.querySelector("p")?.textContent).toBe(literal);
        expect(el.querySelector("img, b, a")).toBeNull();
    });

    it("conserva los saltos de línea, muestra las viñetas como lista y parte las palabras largas (R3)", () => {
        const el = render("Uno\nDos\n- primero\n- segundo");
        const paragraph = el.querySelector("p");
        expect(paragraph?.textContent).toBe("Uno\nDos");
        expect(paragraph?.classList.contains("whitespace-pre-wrap")).toBe(true);
        expect([...el.querySelectorAll("ul > li")].map((li) => li.textContent)).toEqual(["primero", "segundo"]);
        expect(el.classList.contains("[overflow-wrap:anywhere]")).toBe(true);
        expect(el.classList.contains("min-w-0")).toBe(true);
    });
});
