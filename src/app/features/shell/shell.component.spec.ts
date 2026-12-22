import { provideHttpClient } from "@angular/common/http";
import { HttpTestingController, provideHttpClientTesting } from "@angular/common/http/testing";
import { ApplicationRef, Component, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { provideRouter } from "@angular/router";
import { RouterTestingHarness } from "@angular/router/testing";
import { AuthService } from "@app/core/auth";
import { NoticeWatcher, UnreadCountService } from "@app/core/notifications";
import { LiveNotices, RealtimeClient, WEBSOCKET_FACTORY } from "@app/core/realtime";
import { HOUSEHOLD_STORAGE } from "@app/core/groups";
import { group, groupPage } from "@app/core/groups/group-fixtures";
import { ShellComponent } from "./shell.component";
import { query, spacedText } from "@app/testing/dom";

@Component({ template: "<p id='page'>Página</p>" })
class PageComponent {}

const URL = "/api/v1/notificaciones/unread-count";

async function setup(paths: string[] = ["", "perfil", "cuentas"], role = signal<string>("MEMBER")) {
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
                    children: [
                        ...children,
                        { path: "ancho", component: PageComponent, data: { layout: "wide" } },
                        { path: "**", component: PageComponent },
                    ],
                },
            ]),
            {
                provide: AuthService,
                useValue: {
                    user: signal({ name: "Ana", email: "a@b.c", role: "MEMBER" }),
                    role,
                    accessToken: () => null,
                },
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
const container = (root: HTMLElement) => query(main(root), ":scope > div");

describe("ShellComponent", () => {
    afterEach(() => {
        vi.useRealTimers();
    });

    it("compone cabecera, main#contenido, barra inferior y el contenido de la ruta, sin barra lateral", async () => {
        const { root } = await setup();
        expect(root.querySelector("zx-sidebar")).toBeNull();
        expect(root.querySelector("zx-app-header")).not.toBeNull();
        expect(root.querySelector("zx-bottom-nav")).not.toBeNull();
        const content = main(root);
        expect(content.id).toBe("contenido");
        expect(content.getAttribute("tabindex")).toBe("-1");
        expect(content.classList.contains("max-w-content")).toBe(true);
        expect(content.className).toContain("p-gutter-md");
        expect(content.className).toContain("lg:p-gutter-xl");
        expect(content.className).not.toContain("3.75rem");
        expect(content.className).toContain("env(safe-area-inset-bottom)");
        expect(content.className).toContain("max-lg:pb-[calc(7rem+env(safe-area-inset-bottom))]");
        expect(content.querySelector("#page")).not.toBeNull();
    });

    it("una ruta con layout «wide» cambia el tope y el relleno lateral del main y las demás conservan los de siempre", async () => {
        const { harness, root } = await setup();
        expect(main(root).getAttribute("data-layout")).toBe("default");
        await harness.navigateByUrl("/ancho");
        harness.fixture.detectChanges();
        const content = main(root);
        expect(content.getAttribute("data-layout")).toBe("wide");
        for (const name of [
            "max-w-wide",
            "px-3",
            "pt-gutter-md",
            "sm:px-gutter-md",
            "lg:px-gutter-lg",
            "lg:py-gutter-xl",
        ]) {
            expect(content.classList.contains(name)).toBe(true);
        }
        expect(content.classList.contains("max-w-content")).toBe(false);
        const headerInner = query(root, "[data-testid='header-desktop']");
        expect(headerInner.classList.contains("max-w-content")).toBe(true);
        expect(headerInner.classList.contains("max-w-wide")).toBe(false);
        expect(content.className).toContain("env(safe-area-inset-bottom)");
        await harness.navigateByUrl("/perfil");
        harness.fixture.detectChanges();
        expect(main(root).getAttribute("data-layout")).toBe("default");
        expect(main(root).classList.contains("max-w-content")).toBe(true);
        expect(main(root).classList.contains("max-w-wide")).toBe(false);
    });

    it("el shell suma el aviso de conexión al relleno superior y descuenta su altura del alto mínimo", async () => {
        const { root } = await setup();
        expect(query(root, "zx-shell").classList.contains("zx-below-banner-pad")).toBe(true);
        expect(root.querySelector("header")?.classList.contains("zx-below-banner-top")).toBe(true);
    });

    it("el primer elemento enfocable es «Saltar al contenido» y lleva el foco a main", async () => {
        const { root } = await setup();
        const first = root.querySelector<HTMLElement>("a[href], button");
        expect(first?.textContent.trim()).toBe("Saltar al contenido");
        first?.click();
        expect(document.activeElement).toBe(main(root));
    });

    const topHrefs = (root: HTMLElement) =>
        [...root.querySelectorAll("nav[aria-label='Navegación principal'] > ul > li > a")].map((a) =>
            a.getAttribute("href"),
        );

    it("la cabecera lista solo Inicio y Cuentas y la barra inferior lleva sus cinco destinos", async () => {
        const { root } = await setup();
        expect(topHrefs(root)).toEqual(["/", "/cuentas"]);
        const tabs = [...root.querySelectorAll("zx-bottom-nav nav a, zx-bottom-nav nav button")].map((el) =>
            spacedText(el),
        );
        expect(tabs).toEqual(["Inicio", "Cuentas", "Más"]);
        expect(root.querySelectorAll("nav[aria-label='Navegación principal']")).toHaveLength(1);
        expect(root.querySelectorAll("nav[aria-label='Navegación móvil']")).toHaveLength(1);
    });

    it("«Administración» aparece y desaparece en el menú de cuenta al cambiar el rol de la sesión", async () => {
        const role = signal<string>("MEMBER");
        const { harness, root } = await setup(["", "perfil", "cuentas", "administracion"], role);
        const app = TestBed.inject(ApplicationRef);
        const flush = async () => {
            app.tick();
            await new Promise((resolve) => setTimeout(resolve, 0));
            app.tick();
        };
        const adminLinks = () => document.querySelectorAll("[data-popover-panel] a[href='/administracion']").length;
        document.body.append(root);
        query(root, "zx-account-menu button").click();
        await flush();
        expect(adminLinks()).toBe(0);
        role.set("HOUSEHOLD_ADMIN");
        harness.fixture.detectChanges();
        await flush();
        expect(adminLinks()).toBe(1);
        role.set("READER");
        harness.fixture.detectChanges();
        await flush();
        expect(adminLinks()).toBe(0);
        document.querySelectorAll(".cdk-overlay-container").forEach((node) => {
            node.replaceChildren();
        });
        root.remove();
    });

    it("el título móvil toma la etiqueta del destino actual y no es un h1", async () => {
        const { harness, root } = await setup();
        expect(query(root, "[data-testid='header-title']").textContent.trim()).toBe("Inicio");
        expect(query(root, "[data-testid='header-title']").tagName).toBe("P");
        await harness.navigateByUrl("/cuentas");
        harness.fixture.detectChanges();
        expect(query(root, "[data-testid='header-title']").textContent.trim()).toBe("Cuentas");
        await harness.navigateByUrl("/no-existe");
        harness.fixture.detectChanges();
        expect(query(root, "[data-testid='header-title']").textContent.trim()).toBe("Zephyrus");
    });

    it("mientras el shell está montado la raíz lleva zx-bottom-bar y al destruirse la quita", async () => {
        const { harness } = await setup();
        expect(document.documentElement.classList.contains("zx-bottom-bar")).toBe(true);
        harness.fixture.destroy();
        expect(document.documentElement.classList.contains("zx-bottom-bar")).toBe(false);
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

describe("ShellComponent: hogar activo", () => {
    const USER = { id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaa1b2", name: "Ana", email: "a@b.c", role: "MEMBER" };

    async function setupHousehold(groups: ReturnType<typeof group>[]) {
        TestBed.configureTestingModule({
            providers: [
                provideHttpClient(),
                provideHttpClientTesting(),
                provideRouter([
                    { path: "", component: ShellComponent, children: [{ path: "**", component: PageComponent }] },
                ]),
                {
                    provide: AuthService,
                    useValue: { user: signal(USER), role: signal("MEMBER"), accessToken: () => null },
                },
                { provide: HOUSEHOLD_STORAGE, useValue: null },
            ],
        });
        const http = TestBed.inject(HttpTestingController);
        const harness = await RouterTestingHarness.create();
        await harness.navigateByUrl("/");
        harness.fixture.detectChanges();
        http.expectOne(URL).flush({ unreadCount: 0 });
        const request = http.expectOne((r) => r.url === "/api/v1/grupohogares");
        request.flush(groupPage(groups));
        await harness.fixture.whenStable();
        harness.fixture.detectChanges();
        return { root: harness.fixture.nativeElement as HTMLElement, request };
    }

    it("pide los grupos del usuario al montar (100 por nombre) aunque la cabecera ya no tenga selector", async () => {
        const { root, request } = await setupHousehold([group({ name: "Familia Gómez" })]);
        expect(request.request.params.get("limit")).toBe("100");
        expect(request.request.params.get("sortBy")).toBe("name");
        const desktop = query(root, "[data-testid='header-desktop']");
        expect(desktop.querySelector("zx-household-switcher")).toBeNull();
        expect(desktop.querySelector("select")).toBeNull();
        expect(root.querySelector("select")).toBeNull();
    });

    it("ni con grupos ni sin ellos hay selector de hogar en la cabecera", async () => {
        const { root } = await setupHousehold([]);
        expect(root.querySelector("select")).toBeNull();
        expect(root.querySelector("zx-household-switcher")).toBeNull();
    });

    it("la cabecera móvil tampoco lleva selector", async () => {
        const { root } = await setupHousehold([group()]);
        expect(query(root, "[data-testid='header-mobile']").querySelector("select")).toBeNull();
    });
});

describe("ShellComponent: canal en vivo, avisos y sondeo", () => {
    class FakeSocket {
        static all: FakeSocket[] = [];
        onmessage: ((event: MessageEvent) => void) | null = null;
        onclose: ((event: CloseEvent) => void) | null = null;
        closedWith: number | null = null;

        constructor(
            readonly url: string,
            readonly protocols: string[],
        ) {
            FakeSocket.all.push(this);
        }

        close(code?: number): void {
            this.closedWith = code ?? 1005;
        }
    }

    async function setupLive(token: string | null) {
        FakeSocket.all = [];
        TestBed.configureTestingModule({
            providers: [
                provideHttpClient(),
                provideHttpClientTesting(),
                provideRouter([
                    { path: "", component: ShellComponent, children: [{ path: "**", component: PageComponent }] },
                ]),
                {
                    provide: AuthService,
                    useValue: {
                        user: signal({ id: "u1", name: "Ana", email: "a@b.c", role: "MEMBER" }),
                        role: signal("MEMBER"),
                        accessToken: () => token,
                    },
                },
                { provide: HOUSEHOLD_STORAGE, useValue: null },
                { provide: WEBSOCKET_FACTORY, useValue: (url: string, p: string[]) => new FakeSocket(url, p) },
            ],
        });
        const spies = {
            realtimeStart: vi.spyOn(TestBed.inject(RealtimeClient), "start"),
            realtimeStop: vi.spyOn(TestBed.inject(RealtimeClient), "stop"),
            noticesStart: vi.spyOn(TestBed.inject(LiveNotices), "start"),
            noticesStop: vi.spyOn(TestBed.inject(LiveNotices), "stop"),
            watcherStart: vi.spyOn(TestBed.inject(NoticeWatcher), "start"),
            watcherStop: vi.spyOn(TestBed.inject(NoticeWatcher), "stop"),
            pollStart: vi.spyOn(TestBed.inject(UnreadCountService), "startPolling"),
            pollStop: vi.spyOn(TestBed.inject(UnreadCountService), "stopPolling"),
        };
        const http = TestBed.inject(HttpTestingController);
        const harness = await RouterTestingHarness.create();
        await harness.navigateByUrl("/");
        harness.fixture.detectChanges();
        http.expectOne(URL).flush({ unreadCount: 0 });
        return { harness, http, spies };
    }

    it("al crearse arranca el canal, los avisos en vivo, el vigilante y el sondeo, y al destruirse los detiene", async () => {
        const { harness, spies } = await setupLive("tok");
        expect(spies.realtimeStart).toHaveBeenCalledTimes(1);
        expect(spies.noticesStart).toHaveBeenCalledTimes(1);
        expect(spies.watcherStart).toHaveBeenCalledTimes(1);
        expect(spies.pollStart).toHaveBeenCalledTimes(1);
        expect(spies.realtimeStop).not.toHaveBeenCalled();
        harness.fixture.destroy();
        expect(spies.realtimeStop).toHaveBeenCalledTimes(1);
        expect(spies.noticesStop).toHaveBeenCalledTimes(1);
        expect(spies.watcherStop).toHaveBeenCalledTimes(1);
        expect(spies.pollStop).toHaveBeenCalledTimes(1);
    });

    it("abre una sola conexión con el token de la sesión y la cierra con 1000 al destruirse sin dejar el canal activo", async () => {
        const { harness } = await setupLive("tok-sesion");
        expect(FakeSocket.all).toHaveLength(1);
        expect(FakeSocket.all[0]?.protocols).toEqual(["bearer", "tok-sesion"]);
        harness.fixture.destroy();
        expect(FakeSocket.all[0]?.closedWith).toBe(1000);
        expect(TestBed.inject(RealtimeClient).status()).toBe("idle");
    });

    it("sin token de acceso no abre ninguna conexión y el canal queda en reposo", async () => {
        await setupLive(null);
        expect(FakeSocket.all).toHaveLength(0);
        expect(TestBed.inject(RealtimeClient).status()).toBe("idle");
    });
});

describe("ShellComponent: rutas auxiliares", () => {
    it("incluye la salida con nombre «modal» tras la navegación inferior", async () => {
        const { root } = await setup();
        const outlet = root.querySelector("router-outlet[name='modal']");
        expect(outlet).not.toBeNull();
        expect(outlet?.previousElementSibling?.tagName.toLowerCase()).toBe("zx-bottom-nav");
    });
});
