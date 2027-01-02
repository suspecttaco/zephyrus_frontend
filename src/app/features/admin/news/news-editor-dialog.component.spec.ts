import { DIALOG_DATA } from "@angular/cdk/dialog";
import { HttpTestingController } from "@angular/common/http/testing";
import { TestBed } from "@angular/core/testing";
import { convertToParamMap } from "@angular/router";
import type { ManagedReleaseNote } from "@app/core/release-notes/release-note-model";
import { ModalSession, NOW, TIME_ZONE, ToastService } from "@app/shared";
import { fakeAuth, httpProviders, problem, settle, USER } from "@app/shared/account/account-testing";
import { query, spacedText } from "@app/testing/dom";
import { DRAFT_ID, managedNote, managedPage, publishedNote } from "./news-admin-fixtures";
import { NewsAdminState } from "./news-admin-state.service";
import { NewsEditorDialogComponent } from "./news-editor-dialog.component";
import routes from "./news-editor-modal.routes";
import { adminGuard } from "../admin.guards";

const URL = "/api/v1/novedades/gestion";

interface Options {
    note?: ManagedReleaseNote;
    id?: string;
    now?: string;
}

async function setup(options: Options = {}) {
    const requestClose = vi.fn(() => Promise.resolve());
    const complete = vi.fn(() => Promise.resolve());
    const id = options.id ?? options.note?.id;
    const session = new ModalSession(convertToParamMap(id === undefined ? {} : { id }), "lg", "t-id", "d-id", {
        requestClose,
        complete,
    });
    TestBed.configureTestingModule({
        providers: [
            ...httpProviders(fakeAuth({ ...USER, role: "SYSTEM_ADMIN" })),
            { provide: DIALOG_DATA, useValue: { session } },
            // A las 03:00 UTC en México todavía es el día anterior.
            { provide: NOW, useValue: () => new Date(options.now ?? "2026-12-16T03:00:00Z") },
            { provide: TIME_ZONE, useValue: "America/Mexico_City" },
        ],
    });
    const http = TestBed.inject(HttpTestingController);
    const state = TestBed.inject(NewsAdminState);
    state.load({ page: 1, order: "desc" });
    const note = options.note;
    http.expectOne((request) => request.url === URL).flush(managedPage(note === undefined ? [] : [note]));
    state.select(note ?? null);
    const fixture = TestBed.createComponent(NewsEditorDialogComponent);
    document.body.append(fixture.nativeElement as HTMLElement);
    fixture.detectChanges();
    await settle(fixture);
    const el = fixture.nativeElement as HTMLElement;
    const component = fixture.componentInstance;
    const date = () => query(el, "input[type=date]") as HTMLInputElement;
    const text = () => query(el, "textarea") as HTMLTextAreaElement;
    const box = () => query(el, "input[type=checkbox]") as HTMLInputElement;
    const write = async (field: HTMLInputElement | HTMLTextAreaElement, value: string) => {
        field.value = value;
        field.dispatchEvent(new Event("input"));
        await settle(fixture);
    };
    const submit = async () => {
        el.querySelector("form")?.dispatchEvent(new Event("submit", { cancelable: true }));
        await settle(fixture);
    };
    const sent = () => http.match((request) => request.url.startsWith(URL) && request.method !== "GET");
    const fail = async (
        status: number,
        code: string,
        details: { field: string; message: string; reason?: string }[] = [],
    ) => {
        const [request] = sent();
        const { body, init } = problem(status, code, details);
        request.flush(body, init);
        await settle(fixture);
    };
    const toasts = () =>
        TestBed.inject(ToastService)
            .toasts()
            .map((toast) => toast.message);
    return { fixture, el, http, complete, requestClose, component, date, text, box, write, submit, sent, fail, toasts };
}

const reloads = (env: Awaited<ReturnType<typeof setup>>) =>
    env.http.match((request) => request.url === URL && request.method === "GET");

afterEach(() => {
    document.body.replaceChildren();
});

describe("NewsEditorDialogComponent (R12, R13)", () => {
    it("al crear propone hoy en la zona del usuario, la casilla marcada y el contador", async () => {
        const env = await setup();
        expect(query(env.el, "h2").textContent.trim()).toBe("Nueva novedad");
        expect(env.date().value).toBe("2026-12-15");
        expect(env.box().checked).toBe(true);
        expect(env.box().disabled).toBe(false);
        expect(spacedText(env.el)).toContain("0/4000");
        expect(env.text().getAttribute("maxlength")).toBe("4000");
        expect(spacedText(query(env.el, "[data-testid=preview]"))).toContain("Escribe el texto para ver cómo quedará.");
        expect(env.component.hasUnsavedChanges()).toBe(false);
    });

    it("la vista previa usa el cuerpo de la novedad, sin interpretar HTML", async () => {
        const env = await setup();
        await env.write(env.text(), "Hola <b>x</b>\n- punto");
        const preview = query(env.el, "[data-testid=preview]");
        expect(preview.querySelector("h3")?.textContent.trim()).toBe("15 dic 2026");
        expect(preview.querySelector("p")?.textContent).toBe("Hola <b>x</b>");
        expect(preview.querySelector("b")).toBeNull();
        expect(preview.querySelectorAll("li")).toHaveLength(1);
        expect(spacedText(env.el)).toContain("21/4000");
        expect(env.component.hasUnsavedChanges()).toBe(true);
    });

    it("no envía sin fecha o sin texto tras recortar, y enfoca el primer error", async () => {
        const env = await setup();
        await env.write(env.date(), "");
        await env.write(env.text(), "   \n ");
        await env.submit();
        expect(env.sent()).toHaveLength(0);
        expect(env.el.textContent).toContain("Elige una fecha.");
        expect(env.el.textContent).toContain("Escribe el texto de la novedad.");
        expect(document.activeElement).toBe(env.date());
    });

    it("más de 4000 caracteres no se envían", async () => {
        const env = await setup();
        await env.write(env.text(), "x".repeat(4001));
        await env.submit();
        expect(env.sent()).toHaveLength(0);
        expect(env.el.textContent).toContain("Escribe como máximo 4000 caracteres.");
    });

    it("crea un borrador con el texto normalizado, avisa, recarga y cierra", async () => {
        const env = await setup();
        await env.write(env.text(), "  Algo nuevo  ");
        env.box().click();
        await env.submit();
        const [request] = env.sent();
        expect(request.request.method).toBe("POST");
        expect(request.request.body).toEqual({ date: "2026-12-15", text: "Algo nuevo", announce: false });
        request.flush(managedNote(), { status: 201, statusText: "created" });
        await settle(env.fixture);
        expect(env.toasts()).toEqual(["Borrador guardado."]);
        expect(reloads(env)).toHaveLength(1);
        expect(env.complete).toHaveBeenCalledTimes(1);
        expect(env.component.hasUnsavedChanges()).toBe(false);
    });

    it("editar envía solo lo cambiado", async () => {
        const env = await setup({ note: managedNote() });
        expect(query(env.el, "h2").textContent.trim()).toBe("Editar novedad");
        expect(env.date().value).toBe("2026-12-16");
        await env.write(env.date(), "2026-12-20");
        await env.submit();
        const [request] = env.sent();
        expect(request.request.method).toBe("PATCH");
        expect(request.request.url).toBe(`${URL}/${DRAFT_ID}`);
        expect(request.request.body).toEqual({ date: "2026-12-20" });
        request.flush(managedNote({ date: "2026-12-20" }));
        await settle(env.fixture);
        expect(env.toasts()).toEqual(["Cambios guardados."]);
    });

    it("editar sin cambios cierra sin petición", async () => {
        const env = await setup({ note: managedNote() });
        await env.submit();
        expect(env.sent()).toHaveLength(0);
        expect(env.complete).toHaveBeenCalledTimes(1);
    });

    it("tras la primera publicación la casilla queda bloqueada y no se envía", async () => {
        const env = await setup({ note: publishedNote({ announce: false }) });
        expect(env.box().disabled).toBe(true);
        expect(env.box().checked).toBe(false);
        expect(env.el.textContent).toContain("No se puede cambiar después de publicar por primera vez");
        await env.write(env.text(), "Corregida");
        await env.submit();
        expect(env.sent()[0]?.request.body).toEqual({ text: "Corregida" });
    });

    it("una edición sin fila en memoria se cierra sin pintar nada", async () => {
        const env = await setup({ id: DRAFT_ID });
        expect(env.el.querySelector("zx-modal-frame")).toBeNull();
        expect(env.complete).toHaveBeenCalledTimes(1);
        expect(env.component.hasUnsavedChanges()).toBe(false);
    });

    it("fecha repetida: el error va bajo «Fecha» y no se pierde lo escrito", async () => {
        const env = await setup();
        await env.write(env.text(), "Algo");
        await env.submit();
        await env.fail(409, "conflict", [{ field: "date", message: "x", reason: "date_taken" }]);
        expect(query(env.el, "zx-date-field").textContent).toContain(
            "Ya hay una novedad con esa fecha. Añade el texto a esa entrada.",
        );
        expect(env.text().value).toBe("Algo");
        expect(env.complete).not.toHaveBeenCalled();
    });

    it("casilla bloqueada por el servidor: error bajo la casilla, bloqueo y recarga sin perder el texto", async () => {
        const env = await setup({ note: managedNote() });
        await env.write(env.text(), "Nuevo texto");
        env.box().click();
        await env.submit();
        await env.fail(409, "conflict", [{ field: "announce", message: "x", reason: "announce_locked" }]);
        expect(query(env.el, "[data-testid=announce-error]").textContent.trim()).toBe(
            "No se puede cambiar después de publicar por primera vez",
        );
        const [reload] = reloads(env);
        reload.flush(managedPage([publishedNote({ id: DRAFT_ID, announce: true })]));
        await settle(env.fixture);
        expect(env.box().disabled).toBe(true);
        expect(env.box().checked).toBe(true);
        expect(env.text().value).toBe("Nuevo texto");
    });

    it("un 400 con detalles se muestra bajo su campo", async () => {
        const env = await setup();
        await env.write(env.text(), "Algo");
        await env.submit();
        await env.fail(400, "invalid_request", [{ field: "date", message: "Invalid ISO date" }]);
        expect(query(env.el, "zx-date-field").querySelector(".zx-error-msg")).not.toBeNull();
    });

    it.each([
        [500, "internal_server_error", "No sabemos si se guardó. Revisa la lista antes de repetirlo."],
        [429, "write_quota_exceeded", "Llegaste al máximo de cambios de hoy y no se guardó nada."],
    ])("un %i avisa en el formulario sin cerrarlo", async (status, code, message) => {
        const env = await setup();
        await env.write(env.text(), "Algo");
        await env.submit();
        await env.fail(status, code);
        expect(query(env.el, "zx-alert").textContent).toContain(message);
        expect(env.complete).not.toHaveBeenCalled();
        expect(reloads(env)).toHaveLength(status === 500 ? 1 : 0);
    });

    it("un 404 avisa, recarga y cierra", async () => {
        const env = await setup({ note: managedNote() });
        await env.write(env.text(), "Algo");
        await env.submit();
        await env.fail(404, "not_found");
        expect(env.toasts()).toEqual(["Esa novedad ya no existe."]);
        expect(env.complete).toHaveBeenCalledTimes(1);
    });

    it("«Cancelar» pide cerrar al anfitrión, que decide si confirmar el descarte", async () => {
        const env = await setup();
        const cancel = [...env.el.querySelectorAll("button")].find((b) => b.textContent.trim() === "Cancelar");
        cancel?.click();
        expect(env.requestClose).toHaveBeenCalledTimes(1);
    });

    it("la ruta del modal exige administrador y confirma el descarte", () => {
        expect(routes[0]?.canActivate).toEqual([adminGuard]);
        expect(routes[0]?.data?.["modal"]).toMatchObject({
            size: "lg",
            discard: { discardTitle: "¿Descartar los cambios?" },
        });
    });
});
