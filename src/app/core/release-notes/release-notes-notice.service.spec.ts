import { Dialog } from "@angular/cdk/dialog";
import { HttpTestingController } from "@angular/common/http/testing";
import { Component, ErrorHandler } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { provideRouter, Router } from "@angular/router";
import { fakeAuth, httpProviders, problem, USER } from "@app/shared/account/account-testing";
import { NEWS_NOTICE_LOADER } from "./news-notice-loader";
import { ReleaseNotesNotice } from "./release-notes-notice.service";

const PENDING = "/api/v1/novedades/pendientes";
const SEEN = "/api/v1/novedades/vista";
const THROUGH = "2026-12-25T18:00:00.123Z";
const DATA = { data: [{ date: "2026-12-24", text: "Algo nuevo" }], through: THROUGH };

@Component({ template: "" })
class EmptyComponent {}

const tick = () => new Promise((resolve) => setTimeout(resolve, 5));

interface Options {
    load?: () => Promise<unknown>;
    anonymous?: boolean;
    gate?: Promise<boolean>;
}

async function setup(options: Options = {}) {
    const auth = fakeAuth(options.anonymous ? null : USER);
    const load = vi.fn(options.load ?? (() => Promise.resolve()));
    const handleError = vi.fn();
    TestBed.configureTestingModule({
        providers: [
            provideRouter([
                { path: "aviso", outlet: "modal", component: EmptyComponent },
                { path: "otro", outlet: "modal", component: EmptyComponent },
                { path: "lenta", component: EmptyComponent, canActivate: [() => options.gate ?? true] },
                { path: "**", component: EmptyComponent },
            ]),
            ...httpProviders(auth),
            { provide: NEWS_NOTICE_LOADER, useValue: load },
            { provide: ErrorHandler, useValue: { handleError } },
        ],
    });
    const router = TestBed.inject(Router);
    await router.navigateByUrl("/cuentas?x=1");
    const notices = TestBed.inject(ReleaseNotesNotice);
    const http = TestBed.inject(HttpTestingController);
    const run = async (body: object = DATA) => {
        const done = notices.check();
        http.expectOne(PENDING).flush(body);
        await done;
        await tick();
    };
    return { auth, load, handleError, router, notices, http, run };
}

function place(html: string, focus?: string): void {
    document.body.insertAdjacentHTML("beforeend", html);
    if (focus !== undefined) {
        document.querySelector<HTMLElement>(focus)?.focus();
    }
}

afterEach(() => {
    document.body.replaceChildren();
});

describe("ReleaseNotesNotice", () => {
    it("está abierto solo mientras el diálogo lo declara (R24)", async () => {
        const { notices } = await setup();
        expect(notices.open()).toBe(false);
        notices.setOpen(true);
        expect(notices.open()).toBe(true);
        notices.setOpen(false);
        expect(notices.open()).toBe(false);
    });

    it("con pendientes abre el modal conservando la consulta y guarda la lista (R1, R2)", async () => {
        const { run, router, notices, load } = await setup();
        await run();
        expect(load).toHaveBeenCalledTimes(1);
        expect(router.url).toBe("/cuentas(modal:aviso)?x=1");
        expect(notices.current()?.notes).toEqual(DATA.data);
        expect(notices.current()?.through).toBe(THROUGH);
    });

    it.each([
        ["sin datos", { data: [], through: null }],
        ["sin marca", { data: DATA.data, through: null }],
    ])("%s no abre nada ni carga el código (R1)", async (_case, body) => {
        const { run, router, load, notices } = await setup();
        await run(body);
        expect(router.url).toBe("/cuentas?x=1");
        expect(load).not.toHaveBeenCalled();
        expect(notices.current()).toBeNull();
    });

    it("si la petición falla no muestra nada, no reintenta y no reporta el error (R1)", async () => {
        const { router, notices, http, handleError } = await setup();
        const done = notices.check();
        const { body, init } = problem(500, "internal_server_error");
        http.expectOne(PENDING).flush(body, init);
        await done;
        await tick();
        expect(router.url).toBe("/cuentas?x=1");
        expect(handleError).not.toHaveBeenCalled();
        http.verify();
    });

    it("sin usuario no pide nada", async () => {
        const { notices, http } = await setup({ anonymous: true });
        await notices.check();
        http.expectNone(PENDING);
    });

    it.each([
        [
            "otro modal en la URL",
            async () => {
                await TestBed.inject(Router).navigate([{ outlets: { modal: ["otro"] } }]);
            },
        ],
        [
            "un diálogo abierto",
            () => {
                TestBed.inject(Dialog).open(EmptyComponent);
                document.querySelectorAll("[role=dialog]").forEach((node) => {
                    node.removeAttribute("role");
                });
            },
        ],
        [
            "una hoja o un panel",
            () => {
                place('<div role="dialog"></div>');
            },
        ],
        [
            "una confirmación",
            () => {
                place('<div role="alertdialog"></div>');
            },
        ],
        [
            "el foco en un campo",
            () => {
                place('<input type="email">', "input");
            },
        ],
        [
            "el foco en un área de texto",
            () => {
                place("<textarea></textarea>", "textarea");
            },
        ],
        [
            "el foco en texto editable",
            () => {
                place('<div contenteditable="true" tabindex="0"></div>', "[contenteditable]");
            },
        ],
    ] as const)("con %s no se abre ni se marca (R5)", async (_case, arrange) => {
        const { run, router, notices, http } = await setup();
        await arrange();
        const before = router.url;
        await run();
        expect(router.url).toBe(before);
        expect(notices.current()).toBeNull();
        http.expectNone(SEEN);
    });

    it("el foco en una casilla no lo impide (R5)", async () => {
        const { run, router } = await setup();
        place('<input type="checkbox">', "input");
        await run();
        expect(router.url).toContain("(modal:aviso)");
    });

    it("si el código no carga queda pendiente sin navegar ni reportar (R6)", async () => {
        const { run, router, notices, http, handleError } = await setup({
            load: () => Promise.reject(new TypeError("Failed to fetch dynamically imported module: /chunk.js")),
        });
        await run();
        expect(router.url).toBe("/cuentas?x=1");
        expect(notices.current()).toBeNull();
        expect(handleError).not.toHaveBeenCalled();
        http.expectNone(SEEN);
    });

    it("espera a que termine la navegación en curso antes de decidir (R5)", async () => {
        let release: (value: boolean) => void = () => undefined;
        const gate = new Promise<boolean>((resolve) => {
            release = resolve;
        });
        const { notices, http, router } = await setup({ gate });
        const navigation = router.navigateByUrl("/lenta");
        const done = notices.check();
        http.expectOne(PENDING).flush(DATA);
        await tick();
        expect(router.url).toBe("/cuentas?x=1");
        release(true);
        await navigation;
        await done;
        await tick();
        expect(router.url).toBe("/lenta(modal:aviso)");
    });

    it.each(["se desmonta el marco", "cambia el usuario"])("si %s antes de la respuesta no abre nada", async (what) => {
        const { notices, http, router, auth } = await setup();
        const done = notices.check();
        if (what === "cambia el usuario") {
            auth.user.set({ ...USER, id: "otro" });
        } else {
            notices.cancel();
        }
        http.expectOne(PENDING).flush(DATA);
        await done;
        await tick();
        expect(router.url).toBe("/cuentas?x=1");
    });

    it("marca una sola vez con el `through` recibido y no falla si el servidor rechaza (R4)", async () => {
        const { run, notices, http, handleError } = await setup();
        await run();
        const notice = notices.current();
        if (!notice) {
            throw new Error("sin aviso");
        }
        notices.markSeen(notice);
        notices.markSeen(notice);
        const request = http.expectOne(SEEN);
        expect(request.request.body).toEqual({ through: THROUGH });
        const { body, init } = problem(400, "invalid_request");
        request.flush(body, init);
        expect(handleError).not.toHaveBeenCalled();
        http.verify();
    });

    it("con la sesión terminada no marca (R4)", async () => {
        const { run, notices, http, auth } = await setup();
        await run();
        const notice = notices.current();
        auth.user.set(null);
        expect(notices.current()).toBeNull();
        if (notice) {
            notices.markSeen(notice);
        }
        http.expectNone(SEEN);
    });
});
