import { Location } from "@angular/common";
import { provideHttpClient, withInterceptors } from "@angular/common/http";
import { HttpTestingController, provideHttpClientTesting } from "@angular/common/http/testing";
import { ApplicationRef, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { provideRouter, Router } from "@angular/router";
import { RouterTestingHarness } from "@angular/router/testing";
import { routes } from "@app/app.routes";
import { errorInterceptor } from "@app/core/api";
import { AuthService } from "@app/core/auth";
import { ReleaseNotesNotice } from "@app/core/release-notes/release-notes-notice.service";
import { ShellComponent } from "@app/features/shell/shell.component";
import { NOW, TIME_ZONE } from "@app/shared";
import { USER } from "@app/shared/account/account-testing";
import { query } from "@app/testing/dom";

const PENDING = "/api/v1/novedades/pendientes";
const SEEN = "/api/v1/novedades/vista";
const THROUGH = "2026-12-26T01:02:03.456Z";
const NOTES = [
    { date: "2026-12-25", text: "Novedad de navidad\n- con lista" },
    { date: "2026-12-22", text: "Novedad anterior" },
];

async function settle() {
    for (let index = 0; index < 6; index += 1) {
        TestBed.inject(ApplicationRef).tick();
        await new Promise((resolve) => setTimeout(resolve, 0));
    }
}

const modal = () => document.querySelector<HTMLElement>("zx-news-notice-dialog");

async function open(url = "/no-existe") {
    const user = signal<typeof USER | null>(USER);
    const auth = {
        status: signal("authenticated"),
        restorePhase: () => "done",
        user,
        role: signal("MEMBER"),
        accessToken: () => null,
        logout: vi.fn(),
    };
    TestBed.configureTestingModule({
        providers: [
            provideRouter(routes),
            provideHttpClient(withInterceptors([errorInterceptor])),
            provideHttpClientTesting(),
            { provide: AuthService, useValue: auth },
            { provide: NOW, useValue: () => new Date("2027-01-01T18:00:00Z") },
            { provide: TIME_ZONE, useValue: "America/Mexico_City" },
        ],
    });
    const http = TestBed.inject(HttpTestingController);
    const router = TestBed.inject(Router);
    router.setUpLocationChangeListener();
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl(url, ShellComponent);
    const deliver = async () => {
        http.expectOne(PENDING).flush({ data: NOTES, through: THROUGH });
        await vi.waitFor(async () => {
            await settle();
            expect(modal()?.querySelector("zx-modal-frame")).toBeTruthy();
        });
    };
    const closed = async () => {
        await vi.waitFor(async () => {
            await settle();
            expect(modal()).toBeNull();
        });
    };
    const marked = () => http.match((request) => request.url === SEEN);
    return { http, router, harness, user, deliver, closed, marked };
}

const button = (name: string) => {
    const found = [...(modal()?.querySelectorAll("button") ?? [])].find(
        (item) => item.textContent.trim() === name || item.getAttribute("aria-label") === name,
    );
    if (!found) {
        throw new Error(`Sin botón ${name}`);
    }
    return found;
};

afterEach(() => {
    document.querySelectorAll(".cdk-overlay-container").forEach((node) => {
        node.replaceChildren();
    });
});

describe("aviso de novedades al entrar", () => {
    it("muestra lo pendiente en el orden recibido con título, fechas y pie, sobre la vista actual (R2)", async () => {
        const { router, deliver, http } = await open();
        await deliver();
        expect(router.url).toBe("/no-existe(modal:aviso)");
        const title = query(document.documentElement, "zx-news-notice-dialog h2");
        expect(title.textContent.trim()).toBe("Novedades");
        expect(document.querySelector("[role=dialog]")?.getAttribute("aria-labelledby")).toBe(title.id);
        expect([...(modal()?.querySelectorAll("h3") ?? [])].map((h) => h.textContent)).toEqual([
            "25 dic 2026",
            "22 dic 2026",
        ]);
        expect(modal()?.querySelectorAll("li.zx-item-in")).toHaveLength(2);
        expect(modal()?.querySelector("footer a")?.textContent.trim()).toBe("Ver todas las novedades");
        expect(button("Entendido")).toBeTruthy();
        expect(modal()?.textContent).not.toMatch(/versi[oó]n/i);
        http.expectNone(SEEN);
    });

    it.each([
        [
            "«Entendido»",
            () => {
                button("Entendido").click();
            },
        ],
        [
            "la X",
            () => {
                button("Cerrar modal").click();
            },
        ],
        ["Escape", () => document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }))],
        [
            "el fondo",
            () => {
                query(document.documentElement, ".cdk-overlay-backdrop").click();
            },
        ],
        [
            "Atrás",
            () => {
                TestBed.inject(Location).back();
            },
        ],
    ] as const)("cerrar con %s marca una vez con el `through` del servidor (R4)", async (_case, close) => {
        const { deliver, closed, marked, router } = await open();
        await deliver();
        close();
        await closed();
        const requests = marked();
        expect(requests).toHaveLength(1);
        expect(requests[0]?.request.method).toBe("PUT");
        expect(requests[0]?.request.body).toEqual({ through: THROUGH });
        expect(router.url).toBe("/no-existe");
    });

    it("«Ver todas las novedades» cierra, marca y abre el historial (R2, R4)", async () => {
        const { deliver, closed, marked, router } = await open();
        await deliver();
        query(document.documentElement, "zx-news-notice-dialog footer a").click();
        await closed();
        await vi.waitFor(async () => {
            await settle();
            expect(router.url).toBe("/novedades");
        });
        expect(marked()).toHaveLength(1);
    });

    it("declara el aviso abierto mientras el diálogo está montado y cerrarlo no marca notificaciones (R24, R25)", async () => {
        const { deliver, closed, marked, http } = await open();
        const notices = TestBed.inject(ReleaseNotesNotice);
        expect(notices.open()).toBe(false);
        await deliver();
        expect(notices.open()).toBe(true);
        button("Entendido").click();
        await closed();
        expect(notices.open()).toBe(false);
        expect(marked()).toHaveLength(1);
        http.expectNone((request) => request.url.includes("/notificaciones/") && request.method === "PATCH");
    });

    it("si la sesión terminó no marca (R4)", async () => {
        const { deliver, closed, marked, user } = await open();
        await deliver();
        user.set(null);
        TestBed.inject(Location).back();
        await closed();
        expect(marked()).toHaveLength(0);
    });

    it("entrar por la dirección sin nada pendiente cierra sin marcar", async () => {
        const { http, closed, router, marked } = await open("/no-existe(modal:aviso)");
        await closed();
        await vi.waitFor(async () => {
            await settle();
            expect(router.url).toBe("/no-existe");
        });
        http.expectOne(PENDING).flush({ data: [], through: null });
        await settle();
        expect(marked()).toHaveLength(0);
    });
});
