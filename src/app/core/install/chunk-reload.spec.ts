import { Component } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { Router, provideRouter, withNavigationErrorHandler } from "@angular/router";
import { BROWSER_WINDOW } from "./browser-window";
import { clearChunkReloadMark, reloadOnMissingChunk } from "./chunk-reload";

@Component({ template: "" })
class PageComponent {}

const CHROMIUM = "Failed to fetch dynamically imported module: https://x/chunk-A.js";

function setup(options: { online?: boolean; message?: string; storage?: boolean } = {}) {
    const marks = new Map<string, string>();
    const assign = vi.fn();
    const fail = () => {
        if (options.storage === false) {
            throw new Error("SecurityError");
        }
    };
    const view = {
        navigator: { onLine: options.online ?? true },
        location: { assign },
        sessionStorage: {
            getItem: (key: string) => {
                fail();
                return marks.get(key) ?? null;
            },
            setItem: (key: string, value: string) => {
                fail();
                marks.set(key, value);
            },
            removeItem: (key: string) => {
                fail();
                marks.delete(key);
            },
        },
    };
    TestBed.configureTestingModule({
        providers: [
            { provide: BROWSER_WINDOW, useValue: view },
            provideRouter(
                [
                    { path: "", component: PageComponent },
                    {
                        path: "reportes",
                        loadComponent: () => Promise.reject(new TypeError(options.message ?? CHROMIUM)),
                    },
                ],
                withNavigationErrorHandler(reloadOnMissingChunk),
            ),
        ],
    });
    TestBed.runInInjectionContext(clearChunkReloadMark);
    const router = TestBed.inject(Router);
    const go = (url: string) => router.navigateByUrl(url).catch(() => false);
    return { assign, go, marks };
}

describe("recarga por chunk ausente", () => {
    it.each([
        ["Chromium", CHROMIUM],
        ["Firefox", "error loading dynamically imported module: https://x/chunk-A.js"],
        ["Safari", "Importing a module script failed."],
        ["Safari con index.html en su lugar", "'text/html' is not a valid JavaScript MIME type."],
    ])("%s: recarga en la dirección de destino (R13)", async (_browser, message) => {
        const { go, assign } = setup({ message });
        await go("/reportes?mes=2027-01");
        expect(assign).toHaveBeenCalledExactlyOnceWith("/reportes?mes=2027-01");
    });

    it("si vuelve a fallar no recarga otra vez (R13)", async () => {
        const { go, assign } = setup();
        await go("/reportes");
        await go("/reportes");
        expect(assign).toHaveBeenCalledTimes(1);
    });

    it("una navegación correcta limpia la marca y un despliegue posterior vuelve a recargar (R13)", async () => {
        const { go, assign, marks } = setup();
        await go("/reportes");
        await go("/");
        expect(marks.size).toBe(0);
        await go("/reportes");
        expect(assign).toHaveBeenCalledTimes(2);
    });

    it.each([
        ["sin conexión", { online: false }],
        ["con otro error", { message: "Cannot read properties of undefined" }],
        ["sin almacenamiento donde dejar la marca", { storage: false }],
    ])("%s no recarga (R13, R14)", async (_case, options) => {
        const { go, assign } = setup(options);
        await go("/reportes");
        expect(assign).not.toHaveBeenCalled();
    });
});
