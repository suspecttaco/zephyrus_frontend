import { TestBed } from "@angular/core/testing";
import { ActiveGroup } from "@app/core/groups";
import { ANA_ID, group, GROUP_ID, LUIS_ID, member, trio } from "@app/core/groups/group-fixtures";
import type { GlobalRole } from "@app/core/auth";
import { ToastService } from "@app/shared";
import { query, queryButton } from "@app/testing/dom";
import { GroupFormDialogComponent } from "./group-form-dialog.component";
import { failure, flushActive, GROUPS_URL, mountDialog, resetBody, settle } from "./groups-testing";

async function openCreate(role: GlobalRole = "MEMBER") {
    const v = mountDialog(GroupFormDialogComponent, {}, role);
    await settle(v.fixture);
    return v;
}

async function openEdit(role: GlobalRole = "MEMBER", id = GROUP_ID) {
    const v = mountDialog(GroupFormDialogComponent, { id }, role);
    await settle(v.fixture);
    return v;
}

async function edit(patch = {}, members = trio(), role: GlobalRole = "MEMBER") {
    const v = await openEdit(role);
    v.http.expectOne(`${GROUPS_URL}/${GROUP_ID}`).flush(group(patch));
    v.http.expectOne(`${GROUPS_URL}/${GROUP_ID}/miembros`).flush({ data: members });
    await settle(v.fixture);
    return v;
}

const toasts = () =>
    TestBed.inject(ToastService)
        .toasts()
        .map((t) => t.message);

afterEach(() => {
    TestBed.inject(ToastService).clear();
    resetBody();
});

describe("GroupFormDialogComponent: alta", () => {
    it("muestra el título, el subtítulo del mockup, Nombre y Descripción con sus marcadores y límites", async () => {
        const v = await openCreate();
        expect(query(v.el, "h2").textContent.trim()).toBe("Nuevo grupo");
        expect(query(v.el, "h2").id).toBe("t");
        expect(v.el.textContent).toContain("Quien crea el grupo queda como administrador del hogar.");
        const labels = [...v.el.querySelectorAll("label")].map((l) => l.textContent.trim());
        expect(labels).toEqual(["Nombre", "Descripción"]);
        expect(v.field("Nombre").getAttribute("placeholder")).toBe("Ej. Familia Gómez");
        expect(v.field("Nombre").getAttribute("maxlength")).toBe("200");
        expect(v.field("Descripción").tagName).toBe("TEXTAREA");
        expect(v.field("Descripción").getAttribute("placeholder")).toBe("Notas o propósito del grupo");
        expect(v.field("Descripción").getAttribute("maxlength")).toBe("1000");
        expect(v.el.textContent).toContain("Hasta 200 caracteres.");
        expect(v.el.textContent).toContain("Opcional, hasta 1000 caracteres.");
        expect(queryButton(v.el, "button[type='submit']").textContent.trim()).toBe("Crear grupo");
    });

    it("«Cancelar» pide el cierre del modal", async () => {
        const v = await openCreate();
        const cancel = [...v.el.querySelectorAll("button")].find((b) => b.textContent.trim() === "Cancelar");
        cancel?.click();
        expect(v.requestClose).toHaveBeenCalledTimes(1);
    });

    it.each(["", "   "])("el nombre %j no llama a la API y avisa", async (name) => {
        const v = await openCreate();
        v.type("Nombre", name);
        await v.submit();
        v.http.expectNone(GROUPS_URL);
        expect(v.errors("Nombre")).toEqual(["Escribe el nombre del grupo."]);
    });

    it("sin descripción envía solo el nombre recortado", async () => {
        const v = await openCreate();
        v.type("Nombre", "  Familia Gómez ");
        await v.submit();
        const request = v.http.expectOne(GROUPS_URL);
        expect(request.request.method).toBe("POST");
        expect(request.request.body).toEqual({ name: "Familia Gómez" });
        request.flush(group(), { status: 201, statusText: "Created" });
    });

    it("con descripción envía nombre y descripción", async () => {
        const v = await openCreate();
        v.type("Nombre", "Casa");
        v.type("Descripción", "Gastos");
        await v.submit();
        const request = v.http.expectOne(GROUPS_URL);
        expect(request.request.body).toEqual({ name: "Casa", description: "Gastos" });
        request.flush(group(), { status: 201, statusText: "Created" });
    });

    it("con 201 avisa «Grupo creado.», lo deja activo si no había uno y completa con group-saved", async () => {
        const v = await openCreate();
        await flushActive(v.http, []);
        v.type("Nombre", "Familia Gómez");
        await v.submit();
        v.http.expectOne(GROUPS_URL).flush(group(), { status: 201, statusText: "Created" });
        await settle(v.fixture);
        expect(toasts()).toContain("Grupo creado.");
        expect(TestBed.inject(ActiveGroup).activeId()).toBe(GROUP_ID);
        expect(v.complete).toHaveBeenCalledWith({ type: "group-saved", id: GROUP_ID });
    });

    it("un 400 por campo se muestra traducido bajo el campo y el modal sigue abierto", async () => {
        const v = await openCreate();
        v.type("Nombre", "x");
        await v.submit();
        const { body, init } = failure(400, "invalid_request", [
            { field: "name", message: "Must be at most 200 characters." },
        ]);
        v.http.expectOne(GROUPS_URL).flush(body, init);
        await settle(v.fixture);
        v.el.querySelector<HTMLInputElement>("input")?.dispatchEvent(new Event("blur"));
        await settle(v.fixture);
        expect(v.errors("Nombre")).toEqual(["El nombre admite hasta 200 caracteres."]);
        expect(v.el.textContent).not.toContain("Must be");
        expect(v.complete).not.toHaveBeenCalled();
    });

    it("el doble envío hace una sola petición", async () => {
        const v = await openCreate();
        v.type("Nombre", "Casa");
        const form = v.el.querySelector("form");
        form?.dispatchEvent(new Event("submit", { cancelable: true }));
        form?.dispatchEvent(new Event("submit", { cancelable: true }));
        await settle(v.fixture);
        const requests = v.http.match(GROUPS_URL);
        expect(requests).toHaveLength(1);
        requests[0]?.flush(group(), { status: 201, statusText: "Created" });
    });

    it("el botón muestra carga con aria-busy mientras se envía y no se desactiva de forma nativa", async () => {
        const v = await openCreate();
        v.type("Nombre", "Casa");
        await v.submit();
        const button = queryButton(v.el, "button[type='submit']");
        expect(button.getAttribute("aria-busy")).toBe("true");
        expect(button.getAttribute("aria-disabled")).toBe("true");
        expect(button.disabled).toBe(false);
        expect(button.textContent).toContain("Creando…");
        v.http.expectOne(GROUPS_URL).flush(group(), { status: 201, statusText: "Created" });
    });

    it("hasUnsavedChanges es falso al abrir y verdadero con datos, y vuelve a falso si se borran", async () => {
        const v = await openCreate();
        const dialog = v.fixture.componentInstance;
        expect(dialog.hasUnsavedChanges()).toBe(false);
        v.type("Nombre", "Casa");
        expect(dialog.hasUnsavedChanges()).toBe(true);
        v.type("Nombre", "");
        expect(dialog.hasUnsavedChanges()).toBe(false);
        v.type("Descripción", "Notas");
        expect(dialog.hasUnsavedChanges()).toBe(true);
    });
});

describe("GroupFormDialogComponent: edición", () => {
    it("carga el grupo y los miembros, precarga y muestra el subtítulo con el nombre", async () => {
        const v = await edit({ name: "Casa", description: "Gastos" });
        expect(query(v.el, "h2").textContent.trim()).toBe("Editar grupo");
        expect(v.el.textContent).toContain("Actualiza el nombre o la descripción de Casa.");
        expect(v.field("Nombre").value).toBe("Casa");
        expect(v.field("Descripción").value).toBe("Gastos");
        expect(queryButton(v.el, "button[type='submit']").textContent.trim()).toBe("Guardar cambios");
    });

    it("al cargar deja el foco en el nombre", async () => {
        const v = await edit({ name: "Casa" });
        expect(document.activeElement).toBe(v.field("Nombre"));
    });

    it.each([
        ["solo el nombre", "Hogar", undefined, { name: "Hogar" }],
        ["solo la descripción", undefined, "Otra cosa", { description: "Otra cosa" }],
        ["descripción borrada", undefined, "", { description: null }],
    ] as const)("envía %s", async (_label, name, description, expected) => {
        const v = await edit({ name: "Casa", description: "Gastos" });
        if (name !== undefined) {
            v.type("Nombre", name);
        }
        if (description !== undefined) {
            v.type("Descripción", description);
        }
        await v.submit();
        const request = v.http.expectOne(`${GROUPS_URL}/${GROUP_ID}`);
        expect(request.request.method).toBe("PATCH");
        expect(request.request.body).toEqual(expected);
        request.flush(group({ name: "Hogar" }));
    });

    it("sin cambios muestra «Cambia al menos un dato.» sin petición", async () => {
        const v = await edit();
        await v.submit();
        v.http.expectNone(`${GROUPS_URL}/${GROUP_ID}`);
        expect(v.alert()).toContain("Cambia al menos un dato.");
    });

    it("con 200 actualiza el nombre en ActiveGroup, avisa y completa con group-saved", async () => {
        const v = await edit({ name: "Casa" });
        await flushActive(v.http, [group({ name: "Casa" })]);
        v.type("Nombre", "Hogar");
        await v.submit();
        v.http.expectOne(`${GROUPS_URL}/${GROUP_ID}`).flush(group({ name: "Hogar" }));
        await settle(v.fixture);
        expect(TestBed.inject(ActiveGroup).active()?.name).toBe("Hogar");
        expect(toasts()).toContain("Grupo actualizado.");
        expect(v.complete).toHaveBeenCalledWith({ type: "group-saved", id: GROUP_ID });
    });

    it("un 400 por campo se muestra bajo el campo", async () => {
        const v = await edit({ name: "Casa" });
        v.type("Nombre", "Hogar");
        await v.submit();
        const { body, init } = failure(400, "invalid_request", [
            { field: "name", message: "Must be at least 1 characters." },
        ]);
        v.http.expectOne(`${GROUPS_URL}/${GROUP_ID}`).flush(body, init);
        await settle(v.fixture);
        expect(v.errors("Nombre")).toEqual(["Escribe el nombre del grupo."]);
    });

    it("un miembro del grupo ve «No puedes editar este grupo» con el motivo y «Cerrar», sin formulario ni aviso de descarte", async () => {
        const members = [member(ANA_ID, "MEMBER"), member(LUIS_ID, "GROUP_ADMIN")];
        const v = await edit({}, members);
        const state = query(v.el, "zx-error-state");
        expect(state.textContent).toContain("No puedes editar este grupo");
        expect(state.textContent).toContain("Solo el administrador del hogar puede editarlo.");
        expect(v.el.querySelector("form")).toBeNull();
        expect(v.el.querySelector("button[type='submit']")).toBeNull();
        expect(v.fixture.componentInstance.hasUnsavedChanges()).toBe(false);
        [...state.querySelectorAll("button")].find((b) => b.textContent.trim() === "Cerrar")?.click();
        expect(v.requestClose).toHaveBeenCalledTimes(1);
    });

    it.each([403, 404])("un %i muestra «No encontramos este grupo» con «Cerrar»", async (status) => {
        const v = await openEdit();
        const { body, init } = failure(status, status === 403 ? "forbidden" : "not_found");
        v.http.expectOne(`${GROUPS_URL}/${GROUP_ID}`).flush(body, init);
        v.http.match(`${GROUPS_URL}/${GROUP_ID}/miembros`).forEach((r) => {
            r.flush(body, init);
        });
        await settle(v.fixture);
        expect(query(v.el, "zx-error-state").textContent).toContain("No encontramos este grupo");
        expect(v.el.querySelector("form")).toBeNull();
        expect([...v.el.querySelectorAll("zx-error-state button")].map((b) => b.textContent.trim())).toContain(
            "Cerrar",
        );
    });

    it("un id que no es UUID muestra el estado sin petición", async () => {
        const v = await openEdit("MEMBER", "abc");
        v.http.expectNone((r) => r.url.startsWith(`${GROUPS_URL}/`));
        expect(v.el.textContent).toContain("No encontramos este grupo");
    });

    it("un 404 al guardar muestra «No encontramos este grupo»", async () => {
        const v = await edit({ name: "Casa" });
        v.type("Nombre", "Hogar");
        await v.submit();
        const { body, init } = failure(404, "not_found");
        v.http.expectOne(`${GROUPS_URL}/${GROUP_ID}`).flush(body, init);
        await settle(v.fixture);
        expect(v.el.textContent).toContain("No encontramos este grupo");
    });

    it("un error de servidor al cargar ofrece reintentar", async () => {
        const v = await openEdit();
        const { body, init } = failure(500, "internal_server_error");
        v.http.expectOne(`${GROUPS_URL}/${GROUP_ID}`).flush(body, init);
        v.http.match(`${GROUPS_URL}/${GROUP_ID}/miembros`).forEach((r) => {
            r.flush(body, init);
        });
        await settle(v.fixture);
        const retry = [...v.el.querySelectorAll("zx-error-state button")].find(
            (b) => b.textContent.trim() === "Reintentar",
        );
        expect(retry).toBeTruthy();
    });

    it("hasUnsavedChanges es verdadero solo con cambios respecto del grupo cargado", async () => {
        const v = await edit({ name: "Casa" });
        const dialog = v.fixture.componentInstance;
        expect(dialog.hasUnsavedChanges()).toBe(false);
        v.type("Nombre", "Hogar");
        expect(dialog.hasUnsavedChanges()).toBe(true);
        v.type("Nombre", "Casa");
        expect(dialog.hasUnsavedChanges()).toBe(false);
    });

    it("el administrador del sistema que no administra el hogar no puede editarlo", async () => {
        const v = await openEdit("SYSTEM_ADMIN");
        v.http.expectOne(`${GROUPS_URL}/${GROUP_ID}`).flush(group());
        v.http
            .expectOne(`${GROUPS_URL}/${GROUP_ID}/miembros`)
            .flush({ data: [member(LUIS_ID, "GROUP_ADMIN"), member(ANA_ID, "MEMBER")] });
        await settle(v.fixture);
        expect(v.el.textContent).toContain("No puedes editar este grupo");
        expect(v.el.querySelector("form")).toBeNull();
    });
});
