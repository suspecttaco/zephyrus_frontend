import { BreakpointObserver } from "@angular/cdk/layout";
import { provideHttpClient } from "@angular/common/http";
import { provideHttpClientTesting } from "@angular/common/http/testing";
import { signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { AuthService } from "@app/core/auth";
import { THEME_STORAGE } from "@app/core/theme";
import { NOW, TIME_ZONE } from "@app/shared";
import { of } from "rxjs";
import { PreferencesSectionComponent } from "./preferences-section.component";

function render(narrow: boolean) {
    TestBed.configureTestingModule({
        providers: [
            provideHttpClient(),
            provideHttpClientTesting(),
            { provide: BreakpointObserver, useValue: { observe: () => of({ matches: narrow }) } },
            { provide: AuthService, useValue: { user: signal(null), role: signal(null), status: signal("anonymous") } },
            { provide: THEME_STORAGE, useValue: { getItem: () => null, setItem: () => undefined } },
            { provide: NOW, useValue: () => new Date("2026-12-05T18:00:00Z") },
            { provide: TIME_ZONE, useValue: "America/Mexico_City" },
        ],
    });
    const fixture = TestBed.createComponent(PreferencesSectionComponent);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
}

describe("PreferencesSectionComponent por ancho", () => {
    it.each([
        [
            true,
            "Alterna entre el tema claro y oscuro de la interfaz.",
            "Por defecto: MXN · español de México · tema claro y paleta Bosque y Ámbar. No cambia tu zona horaria.",
        ],
        [
            false,
            "Se guarda en tu cuenta y se aplica en todos tus dispositivos.",
            "Valores por defecto: peso mexicano, español de México, tema claro y paleta Bosque y Ámbar. No cambia tu zona horaria.",
        ],
    ])("con pantalla estrecha=%s usa las ayudas de su mockup", (narrow, dark, reset) => {
        const el = render(narrow);
        expect(el.querySelector("zx-switch")?.textContent).toContain(dark);
        expect(el.querySelector("#preferences-reset-hint")?.textContent.trim()).toBe(reset);
    });
});
