import { HttpTestingController } from "@angular/common/http/testing";
import { ApplicationRef } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { provideRouter, Router } from "@angular/router";
import { RouterTestingHarness } from "@angular/router/testing";
import { NOW, TIME_ZONE } from "@app/shared";
import { fakeAuth, httpProviders, problem } from "@app/shared/account/account-testing";
import { query, queryButton, spacedText } from "@app/testing/dom";
import { NEWS_ROUTES } from "./news.routes";

const url = (page: number) => `/api/v1/novedades?page=${String(page)}&limit=20`;

const note = (day: number) => ({ date: `2026-12-${String(day)}`, text: `Cambio ${String(day)}` });

const pageOf = (data: ReturnType<typeof note>[], page = 1, totalPages = data.length === 0 ? 0 : 1) => ({
    data,
    page,
    limit: 20,
    total: data.length,
    totalPages,
});

async function settle() {
    for (let index = 0; index < 4; index += 1) {
        TestBed.inject(ApplicationRef).tick();
        await new Promise((resolve) => setTimeout(resolve, 0));
    }
}

async function setup(address = "/novedades") {
    TestBed.configureTestingModule({
        providers: [
            provideRouter([{ path: "novedades", children: NEWS_ROUTES }]),
            ...httpProviders(fakeAuth()),
            { provide: NOW, useValue: () => new Date("2027-01-01T18:00:00Z") },
            { provide: TIME_ZONE, useValue: "America/Mexico_City" },
        ],
    });
    const http = TestBed.inject(HttpTestingController);
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl(address);
    await settle();
    const root = harness.fixture.nativeElement as HTMLElement;
    const headings = () => [...root.querySelectorAll("li h2")].map((h) => h.textContent);
    return { http, root, headings, router: TestBed.inject(Router) };
}

describe("NewsPageComponent", () => {
    it("muestra «Cargando novedades…» y luego las entradas en el orden del servidor, sin marcar nada (R8, R9)", async () => {
        const { http, root, headings } = await setup();
        expect(query(root, "zx-skeleton").textContent).toContain("Cargando novedades…");
        expect(query(root, "h1").textContent.trim()).toBe("Novedades");
        http.expectOne(url(1)).flush(pageOf([note(25), note(22)]));
        await settle();
        expect(headings()).toEqual(["25 dic 2026", "22 dic 2026"]);
        expect(root.querySelectorAll("li.zx-item-in")).toHaveLength(2);
        expect(root.querySelector("zx-movements-pager")).toBeNull();
        expect(spacedText(root)).not.toMatch(/versi[oó]n/i);
        http.verify();
    });

    it("sin publicadas muestra el vacío (R9)", async () => {
        const { http, root } = await setup();
        http.expectOne(url(1)).flush(pageOf([]));
        await settle();
        const empty = query(root, "zx-empty-state");
        expect(empty.textContent).toContain("Todavía no hay novedades");
        expect(empty.textContent).toContain("Aquí aparecerán los cambios de la app.");
    });

    it("el error ofrece «Reintentar» y vuelve a pedir (R9)", async () => {
        const { http, root, headings } = await setup();
        const { body, init } = problem(500, "internal_server_error");
        http.expectOne(url(1)).flush(body, init);
        await settle();
        const retry = queryButton(root, "zx-error-state button");
        expect(retry.textContent.trim()).toBe("Reintentar");
        retry.click();
        await settle();
        http.expectOne(url(1)).flush(pageOf([note(24)]));
        await settle();
        expect(headings()).toEqual(["24 dic 2026"]);
    });

    it("si un refresco falla conserva lo visible con aviso y permite reintentar (R9)", async () => {
        const { http, root, headings } = await setup();
        http.expectOne(url(1)).flush(pageOf([note(24)]));
        await settle();
        queryButton(root, "[data-testid=refresh]").click();
        await settle();
        const { body, init } = problem(500, "internal_server_error");
        http.expectOne(url(1)).flush(body, init);
        await settle();
        expect(headings()).toEqual(["24 dic 2026"]);
        const alert = query(root, "[data-testid=reload-failed]");
        expect(alert.textContent).toContain("No se pudo actualizar la lista. Mostramos lo que ya tenías.");
        queryButton(alert, "button").click();
        await settle();
        http.expectOne(url(1)).flush(pageOf([note(25)]));
        await settle();
        expect(headings()).toEqual(["25 dic 2026"]);
    });

    it("pagina de 20 en 20 con la página en la URL y el foco en el título (R8)", async () => {
        const { http, root, router } = await setup();
        http.expectOne(url(1)).flush(pageOf([note(25)], 1, 2));
        await settle();
        expect(query(root, "zx-movements-pager nav").getAttribute("aria-label")).toBe("Paginación de novedades");
        queryButton(root, "[data-testid=pager-next]").click();
        await settle();
        expect(router.url).toBe("/novedades?pagina=2");
        http.expectOne(url(2)).flush(pageOf([note(20)], 2, 2));
        await settle();
        expect(document.activeElement).toBe(query(root, "h1"));
    });

    it("una página fuera de rango vuelve a la última (R8)", async () => {
        const { http, router } = await setup("/novedades?pagina=9");
        http.expectOne(url(9)).flush(pageOf([], 9, 2));
        await settle();
        expect(router.url).toBe("/novedades?pagina=2");
        http.expectOne(url(2)).flush(pageOf([note(20)], 2, 2));
    });

    it.each(["0", "-1", "abc", "1.5"])("pagina=%s se trata como la primera", async (value) => {
        const { http } = await setup(`/novedades?pagina=${value}`);
        http.expectOne(url(1));
    });
});
