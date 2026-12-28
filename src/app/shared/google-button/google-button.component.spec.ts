/// <reference types="node" />
import { readFileSync } from "node:fs";
import { TestBed } from "@angular/core/testing";
import { query, queryButton } from "@app/testing/dom";
import { GoogleButtonComponent } from "./google-button.component";

const css = readFileSync("src/app/shared/google-button/google-button.component.css", "utf8");

function setup(inputs: { loading?: boolean; blocked?: boolean; form?: string } = {}) {
    const fixture = TestBed.createComponent(GoogleButtonComponent);
    for (const [name, value] of Object.entries(inputs)) {
        fixture.componentRef.setInput(name, value);
    }
    const pressed = vi.fn();
    fixture.componentInstance.pressed.subscribe(pressed);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    return { el, button: queryButton(el, "button"), pressed };
}

describe("GoogleButtonComponent", () => {
    it("botón «Continuar con Google» con la «G» servida por la app, de 20 px y sin nombre propio", () => {
        const { el, button, pressed } = setup();
        expect(button.type).toBe("button");
        expect(button.textContent.trim()).toBe("Continuar con Google");
        const logo = query(el, "img") as HTMLImageElement;
        expect(logo.getAttribute("src")).toBe("/google-g.png");
        expect(logo.getAttribute("alt")).toBe("");
        expect([logo.width, logo.height]).toEqual([20, 20]);
        button.click();
        expect(pressed).toHaveBeenCalledTimes(1);
    });

    it("cargando muestra «Abriendo Google…» y no admite otra pulsación", () => {
        const { button, pressed } = setup({ loading: true });
        expect(button.textContent).toContain("Abriendo Google…");
        expect(button.getAttribute("aria-busy")).toBe("true");
        expect(button.getAttribute("aria-disabled")).toBe("true");
        button.click();
        expect(pressed).not.toHaveBeenCalled();
    });

    it("bloqueado conserva el texto y no emite", () => {
        const { button, pressed } = setup({ blocked: true });
        expect(button.textContent.trim()).toBe("Continuar con Google");
        button.click();
        expect(pressed).not.toHaveBeenCalled();
    });

    it("con un formulario es su botón de envío y no emite aparte", () => {
        const { button, pressed } = setup({ form: "f" });
        expect(button.type).toBe("submit");
        expect(button.getAttribute("form")).toBe("f");
        button.click();
        expect(pressed).not.toHaveBeenCalled();
    });

    it("colores, medidas y letra de la guía en claro y oscuro, sin recursos externos", () => {
        const light = css.slice(css.indexOf("\nbutton {"), css.indexOf("\nbutton:hover"));
        expect(light).toContain("border: 1px solid #747775;");
        expect(light).toContain("background: #ffffff;");
        expect(light).toContain("color: #1f1f1f;");
        expect(light).toContain("border-radius: 9999px;");
        expect(light).toContain("min-height: 44px;");
        expect(light).toContain("padding: 0 12px;");
        expect(light).toContain("gap: 10px;");
        expect(light).toContain('font-family: "Google Sans", sans-serif;');
        expect(light).toContain("font-size: 14px;");
        expect(light).toContain("line-height: 20px;");
        const dark = css.slice(css.indexOf(':host-context([data-theme="dark"])'));
        expect(dark).toContain("border-color: #8e918f;");
        expect(dark).toContain("background: #131314;");
        expect(dark).toContain("color: #e3e3e3;");
        expect(css).toContain("node_modules/@fontsource/google-sans/files/google-sans-latin-500-normal.woff2");
        expect(css).not.toMatch(/https?:|fonts\.g|gstatic|var\(--color/);
    });
});
