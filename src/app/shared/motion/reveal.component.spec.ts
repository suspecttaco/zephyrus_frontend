/// <reference types="node" />
import { readFileSync } from "node:fs";
import { Component } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { query } from "@app/testing/dom";
import { RevealComponent } from "./reveal.component";

const css = readFileSync("src/styles/motion.css", "utf8");

@Component({ imports: [RevealComponent], template: "<zx-reveal><p>código</p></zx-reveal>" })
class HostComponent {}

describe("RevealComponent", () => {
    it("envuelve el contenido en un único hijo dentro de la rejilla que crece", () => {
        const fixture = TestBed.createComponent(HostComponent);
        fixture.detectChanges();
        const host = query(fixture.nativeElement as HTMLElement, "zx-reveal");
        expect(host.classList.contains("zx-reveal")).toBe(true);
        expect(host.children).toHaveLength(1);
        expect(host.querySelector("div > p")?.textContent).toBe("código");
    });

    it("usa los tiempos del sistema y con movimiento reducido no anima", () => {
        expect(css).toContain("animation: zx-reveal var(--zx-duration-base) var(--zx-ease-standard) backwards;");
        const reduced = css.slice(css.indexOf("@media (prefers-reduced-motion: reduce)"));
        expect(reduced).toMatch(/\.zx-reveal,\s+\.zx-reveal > \*,[^{]+\{\s+animation: none !important;/);
    });
});
