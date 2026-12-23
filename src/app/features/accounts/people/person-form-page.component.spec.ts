import { TestBed } from "@angular/core/testing";
import { contact, debtPage, SOFIA_ID, ARCHIVED_ID, archivedContact } from "./people-fixtures";
import {
    allById,
    button,
    byId,
    fill,
    open,
    resetBody,
    serve,
    text,
    valueOf,
    toastMessages,
    type Router_,
} from "./people-testing";

afterEach(resetBody);

const post: Router_ = (request) =>
    request.request.method === "POST" && request.request.url.endsWith("/contactos")
        ? { body: contact({ id: "a1000000-0000-4000-8000-0000000000aa" }), status: 201 }
        : undefined;

function submit(env: Awaited<ReturnType<typeof open>>) {
    byId(env, "submit")?.click();
}

describe("alta de contacto", () => {
    it("envía solo el nombre cuando no hay correo, navega al detalle y avisa", async () => {
        const env = await open("/contactos/nueva");
        fill(env, "Nombre", "  Sofía Ramírez  ");
        submit(env);
        const seen = await serve(env, post);
        const sent = seen.filter((item) => item.method === "POST");
        expect(sent).toHaveLength(1);
        expect(sent[0]?.body).toEqual({ name: "Sofía Ramírez" });
        expect(sent[0]?.key).toBeNull();
        expect(env.router.url).toBe("/contactos/a1000000-0000-4000-8000-0000000000aa");
        expect(toastMessages()).toContain("Contacto agregado.");
    });

    it("con correo lo incluye y sin nombre no envía nada", async () => {
        const env = await open("/contactos/nueva");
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

    it("un correo inválido o largo se rechaza antes de enviar", async () => {
        const env = await open("/contactos/nueva");
        fill(env, "Nombre", "Luis");
        fill(env, "Correo", "no-es-correo");
        submit(env);
        const seen = await serve(env, post);
        expect(seen.filter((item) => item.method === "POST")).toHaveLength(0);
        expect(text(env.el)).toContain("Escribe un correo electrónico válido.");
    });

    it("un 409 muestra la explicación y conserva lo escrito", async () => {
        const env = await open("/contactos/nueva");
        fill(env, "Nombre", "Luis");
        submit(env);
        await serve(env, () => ({ fail: 409, code: "conflict" }));
        expect(text(byId(env, "form-error-panel"))).toContain("Ya tienes un contacto con ese nombre o correo");
        expect(valueOf(env, "Nombre")).toBe("Luis");
    });

    it("un 400 con detalles se liga al campo", async () => {
        const env = await open("/contactos/nueva");
        fill(env, "Nombre", "Luis");
        submit(env);
        await serve(env, () => ({
            fail: 400,
            code: "invalid_request",
            details: [{ field: "name", message: "Must be at most 100 characters." }],
        }));
        expect(text(env.el)).toContain("El nombre admite hasta 100 caracteres.");
    });

    it("un resultado desconocido avisa y no navega", async () => {
        const env = await open("/contactos/nueva");
        fill(env, "Nombre", "Luis");
        submit(env);
        await serve(env, () => ({ fail: 500 }));
        expect(text(byId(env, "unknown-panel"))).toContain("No pudimos confirmar si se guardó");
        expect(env.router.url).toBe("/contactos/nueva");
    });

    it("dos clics seguidos mandan una sola petición", async () => {
        const env = await open("/contactos/nueva");
        fill(env, "Nombre", "Luis");
        submit(env);
        submit(env);
        const seen = await serve(env, post);
        expect(seen.filter((item) => item.method === "POST")).toHaveLength(1);
    });

    it("con volver=deuda regresa al formulario de deuda con el contacto nuevo elegido", async () => {
        const env = await open("/contactos/nueva?volver=deuda");
        fill(env, "Nombre", "Luis");
        submit(env);
        await serve(env, post);
        expect(env.router.url).toBe("/contactos/deudas/nueva?persona=a1000000-0000-4000-8000-0000000000aa");
    });

    it("el lector es redirigido a la lista con aviso y sin formulario", async () => {
        const env = await open("/contactos/nueva", { role: "READER" });
        expect(env.router.url).toBe("/contactos");
        expect(toastMessages()).toContain("Tu rol es de solo lectura: no puedes registrar ni cambiar contactos.");
    });
});

describe("edición de contacto", () => {
    const noOpen = (request: Parameters<Router_>[0]) =>
        request.request.url.endsWith("/deudas-personales") ? { body: debtPage([]) } : undefined;

    it("precarga, no deja guardar sin cambios y envía solo lo que cambió", async () => {
        const env = await open(`/contactos/${SOFIA_ID}/editar`, {}, noOpen);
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
        expect(env.router.url).toBe(`/contactos/${SOFIA_ID}`);
    });

    it("vaciar el correo manda email: null", async () => {
        const env = await open(`/contactos/${SOFIA_ID}/editar`, {}, noOpen);
        fill(env, "Correo", "");
        submit(env);
        const seen = await serve(env, (request) =>
            request.request.method === "PATCH" ? { body: contact({ email: null }) } : noOpen(request),
        );
        expect(seen.find((item) => item.method === "PATCH")?.body).toEqual({ email: null });
    });

    it("con deudas abiertas el correo queda deshabilitado con su motivo", async () => {
        const env = await open(`/contactos/${SOFIA_ID}/editar`);
        const input = env.el.querySelector<HTMLInputElement>('input[type="email"]');
        expect(input?.disabled).toBe(true);
        expect(text(env.el)).toContain("El correo no se puede cambiar mientras el contacto tenga deudas abiertas.");
    });

    it("un contacto archivado no se edita: bloque con restaurar", async () => {
        const env = await open(`/contactos/${ARCHIVED_ID}/editar`, {}, noOpen);
        expect(text(byId(env, "archived-block"))).toContain("Un contacto archivado no se puede editar");
        expect(button(env, "Restaurar")).toBeTruthy();
        expect(env.el.querySelector("form")).toBeNull();
        expect(archivedContact().archived).toBe(true);
    });

    it("un id inválido no pide nada y un 404 muestra «No encontramos este contacto»", async () => {
        const bad = await open("/contactos/abc/editar");
        expect(bad.seen.filter((item) => item.path.startsWith("/contactos"))).toHaveLength(0);
        expect(text(bad.el)).toContain("No encontramos este contacto");
        resetBody();
        const gone = await open("/contactos/a1000000-0000-4000-8000-0000000000ff/editar");
        expect(text(gone.el)).toContain("No encontramos este contacto");
    });

    it("un 409 al guardar recarga el contacto y explica", async () => {
        const env = await open(`/contactos/${SOFIA_ID}/editar`, {}, noOpen);
        fill(env, "Nombre", "Otra");
        submit(env);
        const seen = await serve(env, (request) =>
            request.request.method === "PATCH" ? { fail: 409, code: "conflict" } : noOpen(request),
        );
        expect(text(byId(env, "form-error-panel"))).toContain("Este contacto cambió");
        expect(seen.some((item) => item.method === "GET" && item.path === `/contactos/${SOFIA_ID}`)).toBe(true);
    });

    it("salir con cambios sin guardar pide confirmación", async () => {
        const env = await open(`/contactos/${SOFIA_ID}/editar`, { confirm: () => Promise.resolve(false) }, noOpen);
        fill(env, "Nombre", "Cambiado");
        TestBed.tick();
        await env.router.navigateByUrl("/contactos");
        expect(env.confirmCalls).toHaveLength(1);
        expect(env.router.url).toBe(`/contactos/${SOFIA_ID}/editar`);
        expect(allById(env, "submit")).toHaveLength(1);
    });
});
