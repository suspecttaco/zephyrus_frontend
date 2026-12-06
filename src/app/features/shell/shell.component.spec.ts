import { provideHttpClient } from "@angular/common/http";
import { HttpTestingController, provideHttpClientTesting } from "@angular/common/http/testing";
import { Component, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { provideRouter } from "@angular/router";
import { RouterTestingHarness } from "@angular/router/testing";
import { AuthService } from "@app/core/auth";
import { ShellComponent } from "./shell.component";
import { query } from "@app/testing/dom";

@Component({ template: "<p id='page'>Página</p>" })
class PageComponent {}

const URL = "/api/v1/notificaciones/unread-count";

async function setup(paths: string[] = ["", "perfil", "cuentas"]) {
    const children = paths.map((path) => ({
        path,
        ...(path === "" ? { pathMatch: "full" as const } : {}),
        component: PageComponent,
    }));
    TestBed.configureTestingModule({
        providers: [
            provideHttpClient(),
            provideHttpClientTesting(),
            provideRouter([
                {
                    path: "",
                    component: ShellComponent,
                    children: [...children, { path: "**", component: PageComponent }],
                },
            ]),
            {
                provide: AuthService,
                useValue: { user: signal({ name: "Ana", email: "a@b.c", role: "MEMBER" }), role: signal("MEMBER") },
            },
        ],
    });
    const http = TestBed.inject(HttpTestingController);
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl("/");
    harness.fixture.detectChanges();
    http.expectOne(URL).flush({ unreadCount: 0 });
    const root = harness.fixture.nativeElement as HTMLElement;
    return { harness, http, root };
}

const main = (root: HTMLElement) => query(root, "main");
const container = (root: HTMLElement) => main(root).firstElementChild as HTMLElement;

describe("ShellComponent", () => {
    afterEach(() => {
        vi.useRealTimers();
    });

    it("compone barra lateral, cabecera, main#contenido y el contenido de la ruta", async () => {
        const { root } = await setup();
        expect(root.querySelector("zx-sidebar")).not.toBeNull();
        expect(root.querySelector("zx-app-header")).not.toBeNull();
        expect(root.querySelector("zx-bottom-nav")).toBeNull();
        const content = main(root);
        expect(content.id).toBe("contenido");
        expect(content.getAttribute("tabindex")).toBe("-1");
        expect(content.classList.contains("max-w-content")).toBe(true);
        expect(content.className).toContain("p-gutter-md");
        expect(content.className).toContain("lg:p-gutter-xl");
        expect(content.className).toContain("pt-[calc(max(0.75rem,env(safe-area-inset-top))+3.75rem)]");
        expect(content.className).toContain("env(safe-area-inset-bottom)");
        expect(content.querySelector("#page")).not.toBeNull();
    });

    it("el primer elemento enfocable es «Saltar al contenido» y lleva el foco a main", async () => {
        const { root } = await setup();
        const first = root.querySelector<HTMLElement>("a[href], button");
        expect(first?.textContent.trim()).toBe("Saltar al contenido");
        first?.click();
        expect(document.activeElement).toBe(main(root));
    });

    it("el menú lateral lista solo Inicio y Cuentas y no hay barra inferior", async () => {
        const { root } = await setup();
        const side = [...(root.querySelector("zx-sidebar nav")?.querySelectorAll("a") ?? [])].map((a) =>
            a.getAttribute("href"),
        );
        expect(side).toEqual(["/", "/cuentas"]);
        expect(root.querySelector("zx-bottom-nav")).toBeNull();
    });

    it("la primera activación no anima ni mueve el foco", async () => {
        const { root } = await setup();
        expect(container(root).classList.contains("zx-route-enter")).toBe(false);
        expect(document.activeElement).not.toBe(main(root));
    });

    it("al cambiar de ruta anima el contenedor y pasa el foco a main", async () => {
        const { harness, http, root } = await setup();
        const before = container(root).getAttribute("data-route-key");
        await harness.navigateByUrl("/perfil");
        harness.fixture.detectChanges();
        expect(container(root).getAttribute("data-route-key")).not.toBe(before);
        expect(container(root).classList.contains("zx-route-enter")).toBe(true);
        expect(document.activeElement).toBe(main(root));
        http.verify();
    });

    it("un cambio solo de parámetros de consulta no anima ni mueve el foco", async () => {
        const { harness, root } = await setup();
        const key = container(root).getAttribute("data-route-key");
        (document.activeElement as HTMLElement | null)?.blur();
        await harness.navigateByUrl("/?x=1");
        harness.fixture.detectChanges();
        expect(container(root).getAttribute("data-route-key")).toBe(key);
        expect(container(root).classList.contains("zx-route-enter")).toBe(false);
        expect(document.activeElement).not.toBe(main(root));
    });

    it("pide el contador al crearse y al volver a ser visible la pestaña tras 60 s oculta, no antes", async () => {
        vi.useFakeTimers({ toFake: ["Date"] });
        const { http } = await setup();
        const hide = () => {
            Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "hidden" });
            document.dispatchEvent(new Event("visibilitychange"));
        };
        const show = () => {
            Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "visible" });
            document.dispatchEvent(new Event("visibilitychange"));
        };
        hide();
        vi.advanceTimersByTime(10_000);
        show();
        http.expectNone(URL);
        hide();
        vi.advanceTimersByTime(61_000);
        show();
        http.expectOne(URL).flush({ unreadCount: 2 });
        Reflect.deleteProperty(document, "visibilityState");
    });
});
