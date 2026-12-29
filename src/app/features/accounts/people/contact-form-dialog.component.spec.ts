import { TestBed } from "@angular/core/testing";
import { Router } from "@angular/router";
import { ARCHIVED_ID, contact, debtPage, SOFIA_ID } from "./people-fixtures";
import { ContactFormDialogComponent } from "./contact-form-dialog.component";
import {
    allById,
    button,
    byId,
    fill,
    openDialog,
    resetBody,
    serve,
    text,
    toastMessages,
    valueOf,
    type Router_,
} from "./people-testing";

afterEach(resetBody);

const NEW_ID = "a1000000-0000-4000-8000-0000000000aa";
const post: Router_ = (request) =>
    request.request.method === "POST" && request.request.url.endsWith("/contactos")
        ? { body: contact({ id: NEW_ID }), status: 201 }
        : undefined;
const noOpen: Router_ = (request) =>
    request.request.url.endsWith("/deudas-personales") ? { body: debtPage([]) } : undefined;

const open = (params: Record<string, string> = {}, route?: Router_, options = {}) =>
    openDialog(ContactFormDialogComponent, params, options, route);

function submit(env: Pick<Awaited<ReturnType<typeof open>>, "el">) {
    byId(env, "submit")?.click();
}

describe("alta de contacto", () => {
    it("el marco lleva el título y el subtítulo del alta", async () => {
        const env = await open();
        expect(env.session).toBeDefined();
        expect(text(env.el)).toContain("Nombre");
        expect(text(env.el)).toContain("El correo sirve solo para reconocer al contacto: no se le envía nada.");
        expect(env.el.querySelector<HTMLInputElement>("input[placeholder='Ej. Carlos Contreras']")).not.toBeNull();
        expect(env.el.querySelector<HTMLInputElement>("input[placeholder='ejemplo@correo.com']")).not.toBeNull();
    });

    it("envía solo el nombre, avisa y entrega contact-saved al cerrar", async () => {
        const env = await open();
        fill(env, "Nombre", "  Sofía Ramírez  ");
        submit(env);
        const seen = await serve(env, post);
        const sent = seen.filter((item) => item.method === "POST");
        expect(sent).toHaveLength(1);
        expect(sent[0]?.body).toEqual({ name: "Sofía Ramírez" });
        expect(sent[0]?.key).toBeNull();
        expect(env.complete).toHaveBeenCalledExactlyOnceWith({ type: "contact-saved", id: NEW_ID });
        expect(toastMessages()).toContain("Contacto agregado.");
    });

    it("con correo lo incluye y sin nombre no envía nada", async () => {
        const env = await open();
        submit(env);
        const none = await serve(env, post);
        expect(none.filter((item) => item.method === "POST")).toHaveLength(0);
        expect(text(env.el)).toContain("Escribe el nombre del contacto.");
        fill(env, "Nombre", "Luis");
        fill(env, "Correo", "luis@example.com");
        submit(env);
        const seen = await serve(env, post);
        expect(seen.find((item) => item.method === "POST")?.body).toEqual({ name: "Luis", email: "luis@example.com" });
    });

    it("un correo inválido se rechaza antes de enviar", async () => {
        const env = await open();
        fill(env, "Nombre", "Luis");
        fill(env, "Correo", "no-es-correo");
        submit(env);
        const seen = await serve(env, post);
        expect(seen.filter((item) => item.method === "POST")).toHaveLength(0);
        expect(text(env.el)).toContain("Escribe un correo electrónico válido.");
    });

    it("un 409 muestra la explicación y conserva lo escrito", async () => {
        const env = await open();
        fill(env, "Nombre", "Luis");
        submit(env);
        await serve(env, () => ({ fail: 409, code: "conflict" }));
        expect(text(byId(env, "form-error-panel"))).toContain("Ya tienes un contacto con ese nombre o correo");
        expect(valueOf(env, "Nombre")).toBe("Luis");
        expect(env.complete).not.toHaveBeenCalled();
    });

    it("un 400 con detalles se liga al campo", async () => {
        const env = await open();
        fill(env, "Nombre", "Luis");
        submit(env);
        await serve(env, () => ({
            fail: 400,
            code: "invalid_request",
            details: [{ field: "name", message: "Must be at most 100 characters." }],
        }));
        expect(text(env.el)).toContain("El nombre admite hasta 100 caracteres.");
    });

    it("un resultado desconocido avisa dentro del modal y no lo cierra", async () => {
        const env = await open();
        fill(env, "Nombre", "Luis");
        submit(env);
        await serve(env, () => ({ fail: 500 }));
        expect(text(byId(env, "unknown-panel"))).toContain("No pudimos confirmar si se guardó");
        expect(env.complete).not.toHaveBeenCalled();
        expect(env.requestClose).not.toHaveBeenCalled();
    });

    it("dos clics seguidos mandan una sola petición", async () => {
        const env = await open();
        fill(env, "Nombre", "Luis");
        submit(env);
        submit(env);
        const seen = await serve(env, post);
        expect(seen.filter((item) => item.method === "POST")).toHaveLength(1);
    });

    it("con volver=deuda abre el modal de deuda con el contacto nuevo elegido", async () => {
        const env = await open({ volver: "deuda" });
        const navigate = vi.spyOn(TestBed.inject(Router), "navigate").mockResolvedValue(true);
        fill(env, "Nombre", "Luis");
        submit(env);
        await serve(env, post);
        expect(env.complete).toHaveBeenCalledOnce();
        expect(navigate).toHaveBeenCalledExactlyOnceWith(
            [{ outlets: { modal: ["deuda-personal", "nueva", { persona: NEW_ID }] } }],
            { queryParamsHandling: "preserve" },
        );
    });

    it("hasUnsavedChanges es falso al abrir, verdadero al escribir y falso tras guardar", async () => {
        const env = await open();
        expect(env.instance.hasUnsavedChanges()).toBe(false);
        fill(env, "Nombre", "Luis");
        expect(env.instance.hasUnsavedChanges()).toBe(true);
        submit(env);
        await serve(env, post);
        expect(env.instance.hasUnsavedChanges()).toBe(false);
    });

    it("«Cancelar» cierra el modal", async () => {
        const env = await open();
        byId(env, "cancel")?.click();
        expect(env.requestClose).toHaveBeenCalledOnce();
    });
});

describe("edición de contacto", () => {
    it("precarga, no deja guardar sin cambios y envía solo lo que cambió", async () => {
        const env = await open({ id: SOFIA_ID }, noOpen);
        expect(valueOf(env, "Nombre")).toBe("Sofía Ramírez");
        expect(text(byId(env, "no-changes"))).toContain("Cambia al menos un dato.");
        expect(byId(env, "submit")?.getAttribute("aria-disabled")).toBe("true");
        fill(env, "Nombre", "Sofía R.");
        submit(env);
        const seen = await serve(env, (request) =>
            request.request.method === "PATCH" ? { body: contact({ name: "Sofía R." }) } : noOpen(request),
        );
        const patch = seen.find((item) => item.method === "PATCH");
        expect(patch?.path).toBe(`/contactos/${SOFIA_ID}`);
        expect(patch?.body).toEqual({ name: "Sofía R." });
        expect(toastMessages()).toContain("Cambios guardados.");
        expect(env.complete).toHaveBeenCalledExactlyOnceWith({ type: "contact-saved", id: SOFIA_ID });
    });

    it("vaciar el correo manda email: null", async () => {
        const env = await open({ id: SOFIA_ID }, noOpen);
        fill(env, "Correo", "");
        submit(env);
        const seen = await serve(env, (request) =>
            request.request.method === "PATCH" ? { body: contact({ email: null }) } : noOpen(request),
        );
        expect(seen.find((item) => item.method === "PATCH")?.body).toEqual({ email: null });
    });

    it("con deudas abiertas el correo queda deshabilitado con su motivo", async () => {
        const env = await open({ id: SOFIA_ID });
        const input = env.el.querySelector<HTMLInputElement>('input[type="email"]');
        expect(input?.disabled).toBe(true);
        expect(text(env.el)).toContain("El correo no se puede cambiar mientras el contacto tenga deudas abiertas.");
    });

    it("un contacto archivado no se edita: bloque con restaurar y sin formulario", async () => {
        const env = await open({ id: ARCHIVED_ID }, noOpen);
        expect(text(byId(env, "archived-block"))).toContain("Un contacto archivado no se puede editar");
        expect(button(env, "Restaurar")).toBeTruthy();
        expect(env.el.querySelector("form")).toBeNull();
    });

    it("un id inválido no pide nada y un 404 muestra «No encontramos este contacto»", async () => {
        const bad = await open({ id: "abc" });
        expect(bad.seen.filter((item) => item.path.startsWith("/contactos"))).toHaveLength(0);
        expect(text(bad.el)).toContain("No encontramos este contacto");
        resetBody();
        const gone = await open({ id: "a1000000-0000-4000-8000-0000000000ff" });
        expect(text(gone.el)).toContain("No encontramos este contacto");
    });

    it("un 409 al guardar recarga el contacto y explica", async () => {
        const env = await open({ id: SOFIA_ID }, noOpen);
        fill(env, "Nombre", "Otra");
        submit(env);
        const seen = await serve(env, (request) =>
            request.request.method === "PATCH" ? { fail: 409, code: "conflict" } : noOpen(request),
        );
        expect(text(byId(env, "form-error-panel"))).toContain("Este contacto cambió");
        expect(seen.some((item) => item.method === "GET" && item.path === `/contactos/${SOFIA_ID}`)).toBe(true);
    });

    it("con cambios sin guardar hasUnsavedChanges es verdadero y el botón sigue siendo uno", async () => {
        const env = await open({ id: SOFIA_ID }, noOpen);
        fill(env, "Nombre", "Cambiado");
        expect(env.instance.hasUnsavedChanges()).toBe(true);
        expect(allById(env, "submit")).toHaveLength(1);
    });
});

describe("alta de contacto: topes (F66)", () => {
    it("el tope no se presenta como «ya tienes un contacto» y conserva lo escrito", async () => {
        const env = await open();
        fill(env, "Nombre", "Luis");
        submit(env);
        await serve(env, (request) =>
            request.request.method === "POST" ? { fail: 409, code: "limit_reached" } : undefined,
        );
        expect(text(byId(env, "form-error-panel"))).toContain("Llegaste a un límite de la aplicación.");
        expect(text(env.el)).not.toContain("Ya tienes un contacto");
        expect(valueOf(env, "Nombre")).toBe("Luis");
        expect(env.complete).not.toHaveBeenCalled();
    });
});
