import { TestBed } from "@angular/core/testing";
import type { Feedback, FeedbackStatus } from "@app/core/feedback";
import { NOW, TIME_ZONE } from "@app/shared";
import { query, spacedText } from "@app/testing/dom";
import { excerpt } from "../excerpt";
import { FeedbackCardComponent } from "./feedback-card.component";
import { feedback } from "./feedback-fixtures";

function setup(patch: Partial<Feedback> = {}) {
    TestBed.configureTestingModule({
        providers: [
            { provide: NOW, useValue: () => new Date("2026-12-16T18:00:00Z") },
            { provide: TIME_ZONE, useValue: "America/Mexico_City" },
        ],
    });
    const fixture = TestBed.createComponent(FeedbackCardComponent);
    fixture.componentRef.setInput("item", feedback(patch));
    document.body.append(fixture.nativeElement as HTMLElement);
    const chosen: FeedbackStatus[] = [];
    fixture.componentInstance.statusChange.subscribe((status) => chosen.push(status));
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    const checked = () => query(el, "[role=radio][aria-checked=true]").textContent.trim();
    const radio = (name: string) =>
        [...el.querySelectorAll<HTMLButtonElement>("[role=radio]")].find((item) => item.textContent.trim() === name);
    return { fixture, el, chosen, checked, radio, message: () => query(el, "[data-testid=message]") };
}

afterEach(() => {
    document.body.replaceChildren();
});

describe("excerpt (R17)", () => {
    it("deja entero lo que cabe en 280 caracteres y 4 líneas", () => {
        expect(excerpt("a".repeat(280))).toBe("a".repeat(280));
        expect(excerpt("1\n2\n3\n4")).toBe("1\n2\n3\n4");
    });

    it("recorta por caracteres o por líneas sin partir un carácter doble", () => {
        expect(excerpt("a".repeat(281))).toBe(`${"a".repeat(280)}…`);
        expect(excerpt("1\n2\n3\n4\n5")).toBe("1\n2\n3\n4…");
        expect(excerpt("😀".repeat(281))).toBe(`${"😀".repeat(280)}…`);
    });
});

describe("FeedbackCardComponent (R17, R18)", () => {
    it("muestra tipo, estado, fecha y hora en la zona del usuario, autor y mensaje", () => {
        const env = setup();
        const text = spacedText(env.el);
        expect(query(env.el, "[data-testid=type-badge]").textContent).toContain("Problema");
        expect(query(env.el, "[data-testid=status-badge]").textContent).toContain("Nuevo");
        expect(query(env.el, "time").textContent.trim()).toBe("16 dic 2026, 09:30");
        expect(text).toContain("Luis Prueba luis@example.com");
        expect(env.message().textContent).toBe("El total del mes no coincide.");
        expect(env.el.querySelector("[data-testid=expand]")).toBeNull();
    });

    it("pinta el mensaje como texto plano con sus saltos de línea", () => {
        const env = setup({ message: '<script>alert("x")</script>\n**negrita** https://x.example' });
        expect(env.el.querySelector("script, a, strong")).toBeNull();
        expect(env.message().textContent).toBe('<script>alert("x")</script>\n**negrita** https://x.example');
        expect(env.message().className).toContain("whitespace-pre-wrap");
    });

    it("«Ver completo» y «Ocultar» alternan el mensaje largo sin cambiar el estado", () => {
        const env = setup({ message: "b".repeat(400) });
        const button = query(env.el, "[data-testid=expand]");
        expect(button.textContent.trim()).toBe("Ver completo");
        expect(button.getAttribute("aria-expanded")).toBe("false");
        expect(env.message().textContent).toHaveLength(281);
        button.click();
        env.fixture.detectChanges();
        expect(button.textContent.trim()).toBe("Ocultar");
        expect(button.getAttribute("aria-expanded")).toBe("true");
        expect(env.message().textContent).toHaveLength(400);
        expect(env.message().className).toContain("zx-content-in");
        expect(env.chosen).toEqual([]);
    });

    it("«Detalles técnicos» llega plegado y muestra pantalla, versión, ventana y navegador", () => {
        const env = setup();
        const details = query(env.el, "details") as HTMLDetailsElement;
        expect(details.open).toBe(false);
        expect(query(details, "summary").textContent).toContain("Detalles técnicos");
        expect([...details.querySelectorAll("dl > div")].map((row) => spacedText(row))).toEqual([
            "Pantalla /reportes",
            "Versión 1.3.0",
            "Ventana 412 × 915 px",
            "Navegador Mozilla/5.0 (Android 15) Chrome/140",
        ]);
    });

    it("lo que es null se ve como «—»", () => {
        const env = setup({ page: null, appVersion: null, userAgent: null, screenWidth: null });
        expect([...env.el.querySelectorAll("dd")].map((cell) => cell.textContent.trim())).toEqual(["—", "—", "—", "—"]);
    });
});

describe("FeedbackCardComponent: estado (R19)", () => {
    it("nombra el control con el autor, emite la elección y lo bloquea mientras se envía", () => {
        const env = setup();
        expect(query(env.el, "[role=radiogroup]").getAttribute("aria-label")).toBe(
            "Estado del comentario de Luis Prueba",
        );
        expect(env.checked()).toBe("Nuevo");
        env.radio("Leído")?.click();
        expect(env.chosen).toEqual(["READ"]);
        env.fixture.componentRef.setInput("busy", true);
        env.fixture.detectChanges();
        expect(env.radio("Resuelto")?.disabled).toBe(true);
    });

    it("sin confirmación el control vuelve al estado guardado", () => {
        const env = setup();
        env.radio("Resuelto")?.click();
        env.fixture.componentRef.setInput("busy", true);
        env.fixture.detectChanges();
        expect(env.checked()).toBe("Resuelto");
        env.fixture.componentRef.setInput("busy", false);
        env.fixture.detectChanges();
        expect(env.checked()).toBe("Nuevo");
    });
});
