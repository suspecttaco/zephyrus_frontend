import { HttpTestingController } from "@angular/common/http/testing";
import { TestBed } from "@angular/core/testing";
import { provideRouter, Router } from "@angular/router";
import { RouterTestingHarness } from "@angular/router/testing";
import { ActiveGroup } from "@app/core/groups";
import { ANA_ID, group, GROUP_ID, LUIS_ID, member, trio } from "@app/core/groups/group-fixtures";
import type { GlobalRole } from "@app/core/auth";
import { ToastService } from "@app/shared";
import { query, queryButton } from "@app/testing/dom";
import { GroupFormPageComponent } from "./group-form-page.component";
import { unsavedGroupChangesGuard } from "./groups.guards";
import {
    baseProviders,
    failure,
    flushActive,
    formView,
    GROUPS_URL,
    resetBody,
    settle,
    testAuth,
} from "./groups-testing";

async function setup(role: GlobalRole = "MEMBER") {
    const confirm = vi.fn().mockResolvedValue(true);
    TestBed.configureTestingModule({
        providers: [
            provideRouter([
                { path: "grupo", children: [] },
                {
                    path: "grupo/nuevo",
                    component: GroupFormPageComponent,
                    data: { mode: "create" },
                    canDeactivate: [unsavedGroupChangesGuard],
                },
                {
                    path: "grupo/:id/editar",
                    component: GroupFormPageComponent,
                    data: { mode: "edit" },
                    canDeactivate: [unsavedGroupChangesGuard],
                },
                { path: "grupo/:id", children: [] },
            ]),
            ...baseProviders(testAuth(role), confirm),
        ],
    });
    const harness = await RouterTestingHarness.create();
    document.body.append(harness.fixture.nativeElement as HTMLElement);
    return { harness, http: TestBed.inject(HttpTestingController), confirm, router: TestBed.inject(Router) };
}

async function openCreate(role: GlobalRole = "MEMBER") {
    const env = await setup(role);
    await env.harness.navigateByUrl("/grupo/nuevo");
    await settle(env.harness.fixture);
    return { ...env, ...formView(env.harness.fixture) };
}

async function openEdit(id = GROUP_ID) {
    const env = await setup();
    const navigation = env.harness.navigateByUrl(`/grupo/${id}/editar`);
    await navigation;
    await settle(env.harness.fixture);
    return { env, navigation };
}

async function edit(patch = {}, members = trio()) {
    const { env } = await openEdit();
    env.http.expectOne(`${GROUPS_URL}/${GROUP_ID}`).flush(group(patch));
    env.http.expectOne(`${GROUPS_URL}/${GROUP_ID}/miembros`).flush({ data: members });
    await settle(env.harness.fixture);
    return { ...env, ...formView(env.harness.fixture) };
}

afterEach(() => {
    TestBed.inject(ToastService).clear();
    resetBody();
});

describe("GroupFormPageComponent: alta", () => {
    it("muestra Nombre y Descripción en ese orden con «Crear grupo» y «Cancelar»", async () => {
        const v = await openCreate();
        expect(query(v.el, "h1").textContent.trim()).toBe("Nuevo grupo");
        const labels = [...v.el.querySelectorAll("label")].map((l) => l.textContent.trim());
        expect(labels).toEqual(["Nombre", "Descripción"]);
        expect(v.el.querySelector("button[type='submit']")?.textContent.trim()).toBe("Crear grupo");
        expect(query(v.el, "a[href='/grupo']").textContent.trim()).toBe("Cancelar");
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

    it("con 201 avisa «Grupo creado.», lo hace activo si no había uno y navega al detalle", async () => {
        const v = await openCreate();
        await flushActive(v.http, []);
        v.type("Nombre", "Familia Gómez");
        await v.submit();
        v.http.expectOne(GROUPS_URL).flush(group(), { status: 201, statusText: "Created" });
        await settle(v.harness.fixture);
        expect(
            TestBed.inject(ToastService)
                .toasts()
                .map((t) => t.message),
        ).toContain("Grupo creado.");
        expect(TestBed.inject(ActiveGroup).activeId()).toBe(GROUP_ID);
        expect(v.router.url).toBe(`/grupo/${GROUP_ID}`);
    });

    it("un 400 por campo se muestra traducido bajo el campo", async () => {
        const v = await openCreate();
        v.type("Nombre", "x");
        await v.submit();
        const { body, init } = failure(400, "invalid_request", [
            { field: "name", message: "Must be at most 200 characters." },
        ]);
        v.http.expectOne(GROUPS_URL).flush(body, init);
        await settle(v.harness.fixture);
        v.el.querySelector<HTMLInputElement>("input")?.dispatchEvent(new Event("blur"));
        await settle(v.harness.fixture);
        expect(v.errors("Nombre")).toEqual(["El nombre admite hasta 200 caracteres."]);
        expect(v.el.textContent).not.toContain("Must be");
    });

    it("el doble envío hace una sola petición", async () => {
        const v = await openCreate();
        v.type("Nombre", "Casa");
        const form = v.el.querySelector("form");
        form?.dispatchEvent(new Event("submit", { cancelable: true }));
        form?.dispatchEvent(new Event("submit", { cancelable: true }));
        await settle(v.harness.fixture);
        const requests = v.http.match(GROUPS_URL);
        expect(requests).toHaveLength(1);
        requests[0]?.flush(group(), { status: 201, statusText: "Created" });
    });

    it("el botón muestra carga mientras se envía", async () => {
        const v = await openCreate();
        v.type("Nombre", "Casa");
        await v.submit();
        const button = queryButton(v.el, "button[type='submit']");
        expect(button.getAttribute("aria-busy")).toBe("true");
        expect(button.textContent).toContain("Creando…");
        v.http.expectOne(GROUPS_URL).flush(group(), { status: 201, statusText: "Created" });
    });

    it("la guarda de salida avisa con datos y deja salir sin ellos", async () => {
        const v = await openCreate();
        await v.harness.navigateByUrl("/grupo");
        expect(v.confirm).not.toHaveBeenCalled();
        await v.harness.navigateByUrl("/grupo/nuevo");
        await settle(v.harness.fixture);
        v.type("Nombre", "Casa");
        v.confirm.mockResolvedValueOnce(false);
        await v.harness.navigateByUrl("/grupo");
        expect(v.confirm).toHaveBeenCalledTimes(1);
        expect(v.router.url).toBe("/grupo/nuevo");
    });

    it("tras guardar no vuelve a preguntar al salir", async () => {
        const v = await openCreate();
        v.type("Nombre", "Casa");
        await v.submit();
        v.http.expectOne(GROUPS_URL).flush(group(), { status: 201, statusText: "Created" });
        await settle(v.harness.fixture);
        expect(v.confirm).not.toHaveBeenCalled();
    });
});

describe("GroupFormPageComponent: edición", () => {
    it("carga el grupo y los miembros y precarga nombre y descripción", async () => {
        const v = await edit({ name: "Casa", description: "Gastos" });
        expect(query(v.el, "h1").textContent.trim()).toBe("Editar grupo");
        expect(v.field("Nombre").value).toBe("Casa");
        expect(v.field("Descripción").value).toBe("Gastos");
        expect(v.el.querySelector("button[type='submit']")?.textContent.trim()).toBe("Guardar cambios");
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

    it("con 200 actualiza el nombre en ActiveGroup, avisa y vuelve al detalle", async () => {
        const v = await edit({ name: "Casa" });
        await flushActive(v.http, [group({ name: "Casa" })]);
        v.type("Nombre", "Hogar");
        await v.submit();
        v.http.expectOne(`${GROUPS_URL}/${GROUP_ID}`).flush(group({ name: "Hogar" }));
        await settle(v.harness.fixture);
        expect(TestBed.inject(ActiveGroup).active()?.name).toBe("Hogar");
        expect(
            TestBed.inject(ToastService)
                .toasts()
                .map((t) => t.message),
        ).toContain("Grupo actualizado.");
        expect(v.router.url).toBe(`/grupo/${GROUP_ID}`);
    });

    it("un 400 por campo se muestra bajo el campo", async () => {
        const v = await edit({ name: "Casa" });
        v.type("Nombre", "Hogar");
        await v.submit();
        const { body, init } = failure(400, "invalid_request", [
            { field: "name", message: "Must be at least 1 characters." },
        ]);
        v.http.expectOne(`${GROUPS_URL}/${GROUP_ID}`).flush(body, init);
        await settle(v.harness.fixture);
        expect(v.errors("Nombre")).toEqual(["Escribe el nombre del grupo."]);
    });

    it("un miembro del grupo es llevado al detalle con el aviso y no ve el formulario", async () => {
        const members = [member(ANA_ID, "MEMBER"), member(LUIS_ID, "GROUP_ADMIN")];
        const v = await edit({}, members);
        expect(v.router.url).toBe(`/grupo/${GROUP_ID}`);
        expect(
            TestBed.inject(ToastService)
                .toasts()
                .map((t) => t.message),
        ).toContain("Solo el administrador del grupo puede editarlo.");
        expect(v.el.querySelector("form")).toBeNull();
    });

    it.each([403, 404])("un %i muestra «No encontramos este grupo»", async (status) => {
        const { env } = await openEdit();
        const { body, init } = failure(status, status === 403 ? "forbidden" : "not_found");
        env.http.expectOne(`${GROUPS_URL}/${GROUP_ID}`).flush(body, init);
        env.http.match(`${GROUPS_URL}/${GROUP_ID}/miembros`).forEach((r) => {
            r.flush(body, init);
        });
        await settle(env.harness.fixture);
        const el = env.harness.fixture.nativeElement as HTMLElement;
        expect(query(el, "zx-error-state").textContent).toContain("No encontramos este grupo");
        expect(el.querySelector("form")).toBeNull();
    });

    it("un id que no es UUID muestra el estado sin petición", async () => {
        const env = await setup();
        await env.harness.navigateByUrl("/grupo/abc/editar");
        await settle(env.harness.fixture);
        env.http.expectNone((r) => r.url.startsWith(`${GROUPS_URL}/`));
        expect((env.harness.fixture.nativeElement as HTMLElement).textContent).toContain("No encontramos este grupo");
    });

    it("un 404 al guardar muestra «No encontramos este grupo»", async () => {
        const v = await edit({ name: "Casa" });
        v.type("Nombre", "Hogar");
        await v.submit();
        const { body, init } = failure(404, "not_found");
        v.http.expectOne(`${GROUPS_URL}/${GROUP_ID}`).flush(body, init);
        await settle(v.harness.fixture);
        expect(v.el.textContent).toContain("No encontramos este grupo");
    });

    it("un error de servidor al cargar ofrece reintentar", async () => {
        const { env } = await openEdit();
        const { body, init } = failure(500, "internal_server_error");
        env.http.expectOne(`${GROUPS_URL}/${GROUP_ID}`).flush(body, init);
        env.http.match(`${GROUPS_URL}/${GROUP_ID}/miembros`).forEach((r) => {
            r.flush(body, init);
        });
        await settle(env.harness.fixture);
        const el = env.harness.fixture.nativeElement as HTMLElement;
        const retry = [...el.querySelectorAll("zx-error-state button")].find(
            (b) => b.textContent.trim() === "Reintentar",
        );
        expect(retry).toBeTruthy();
    });

    it("la guarda de salida avisa solo si hay cambios", async () => {
        const v = await edit({ name: "Casa" });
        v.type("Nombre", "Hogar");
        v.confirm.mockResolvedValueOnce(false);
        await v.harness.navigateByUrl("/grupo");
        expect(v.confirm).toHaveBeenCalledTimes(1);
        expect(v.router.url).toBe(`/grupo/${GROUP_ID}/editar`);
    });

    it("el administrador global edita aunque no sea miembro", async () => {
        const env = await setup("HOUSEHOLD_ADMIN");
        await env.harness.navigateByUrl(`/grupo/${GROUP_ID}/editar`);
        await settle(env.harness.fixture);
        env.http.expectOne(`${GROUPS_URL}/${GROUP_ID}`).flush(group());
        env.http.expectOne(`${GROUPS_URL}/${GROUP_ID}/miembros`).flush({ data: [member(LUIS_ID, "GROUP_ADMIN")] });
        await settle(env.harness.fixture);
        expect(formView(env.harness.fixture).field("Nombre").value).toBe("Familia Gómez");
    });
});
