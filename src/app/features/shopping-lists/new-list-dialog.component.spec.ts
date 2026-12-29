import { signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { ActiveGroup } from "@app/core/groups";
import { group, GROUP_ID, OTHER_GROUP_ID } from "@app/core/groups/group-fixtures";
import { LimitsService } from "@app/core/limits/limits.service";
import { LIST_ID, listPage, shoppingList, threeLists } from "./shopping-fixtures";
import {
    answer,
    byTestId,
    failure,
    fillIn,
    flushGroups,
    LIST_TABLE,
    LISTS_URL,
    must,
    open,
    resetBody,
    rosterTable,
    settle,
    setup,
    text,
    toastMessages,
    type Env,
} from "./shopping-testing";

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function openDialog(env: Pick<Env, "el" | "fixture">): Promise<HTMLElement> {
    must(byTestId(env.el, "new-list")).click();
    await settle(env.fixture);
    return must(document.querySelector<HTMLElement>("zx-new-list-dialog"));
}

const posts = (env: Pick<Env, "http">) => env.http.match((r) => r.url === LISTS_URL && r.method === "POST");

afterEach(() => {
    resetBody();
});

describe("NewListDialog: alta de lista (R7)", () => {
    it("abre con foco en «Nombre», aviso de no editable y rol de diálogo", async () => {
        const env = await open("/listas", LIST_TABLE(listPage(threeLists())));
        const dialog = await openDialog(env);
        expect(text(dialog.querySelector("h2"))).toBe("Nueva lista");
        expect(text(byTestId(dialog, "immutable-note"))).toBe("Una lista no se puede renombrar ni eliminar después.");
        expect(document.activeElement?.closest("zx-text-field")).not.toBeNull();
        expect(document.querySelector("[role='dialog']")?.getAttribute("aria-modal")).toBe("true");
    });

    it("«Cancelar» y Escape cierran sin petición y devuelven el foco al botón de origen", async () => {
        const env = await open("/listas", LIST_TABLE(listPage(threeLists())));
        const origin = must(byTestId(env.el, "new-list"));
        origin.focus();
        const dialog = await openDialog(env);
        must(byTestId(dialog, "new-list-cancel")).click();
        await sleep(300);
        await settle(env.fixture);
        expect(document.querySelector("zx-new-list-dialog")).toBeNull();
        expect(document.activeElement).toBe(origin);
        const again = await openDialog(env);
        again.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
        await sleep(300);
        await settle(env.fixture);
        expect(document.querySelector("zx-new-list-dialog")).toBeNull();
        expect(posts(env)).toHaveLength(0);
    });

    it("nombre vacío, solo espacios o de 121 caracteres se rechaza sin petición; 120 pasa", async () => {
        const env = await open("/listas", LIST_TABLE(listPage(threeLists())));
        const dialog = await openDialog(env);
        for (const value of ["", "   "]) {
            fillIn(dialog, "Nombre", value, env.fixture);
            byTestId(dialog, "new-list-submit")?.click();
            await settle(env.fixture);
            expect(text(dialog)).toContain("Escribe un nombre.");
        }
        fillIn(dialog, "Nombre", "x".repeat(121), env.fixture);
        byTestId(dialog, "new-list-submit")?.click();
        await settle(env.fixture);
        expect(text(dialog)).toContain("El nombre puede tener hasta 120 caracteres.");
        expect(posts(env)).toHaveLength(0);
        fillIn(dialog, "Nombre", "x".repeat(120), env.fixture);
        byTestId(dialog, "new-list-submit")?.click();
        await settle(env.fixture);
        expect(posts(env)).toHaveLength(1);
    });

    it("manda { groupId, name } recortado, navega al detalle con aviso y ve un solo POST con doble toque", async () => {
        const env = await open("/listas", LIST_TABLE(listPage(threeLists())));
        const dialog = await openDialog(env);
        fillIn(dialog, "Nombre", "  Súper  ", env.fixture);
        const submit = must(byTestId(dialog, "new-list-submit"));
        submit.click();
        submit.click();
        await settle(env.fixture);
        const sent = posts(env);
        expect(sent).toHaveLength(1);
        expect(sent[0]?.request.body).toEqual({ groupId: GROUP_ID, name: "Súper" });
        sent[0]?.flush(shoppingList({ id: LIST_ID, name: "Súper" }), { status: 201, statusText: "Created" });
        await sleep(300);
        await settle(env.fixture);
        expect(env.router.url).toBe(`/listas/${LIST_ID}`);
        expect(toastMessages()).toContain("Lista creada.");
        expect(document.querySelector("zx-new-list-dialog")).toBeNull();
    });

    it("el hogar queda fijado al abrir: si cambia a mitad de vuelo el POST sigue yendo al original", async () => {
        const env = await setup();
        await flushGroups(env, [group(), group({ id: OTHER_GROUP_ID, name: "Zona norte" })]);
        await answer(env, { ...rosterTable(), ...LIST_TABLE(listPage([])) });
        await answer(env, { ...rosterTable(), ...LIST_TABLE(listPage([])) });
        const dialog = await openDialog(env);
        fillIn(dialog, "Nombre", "Súper", env.fixture);
        byTestId(dialog, "new-list-submit")?.click();
        await settle(env.fixture);
        TestBed.inject(ActiveGroup).select(OTHER_GROUP_ID);
        await settle(env.fixture);
        const [request] = posts(env);
        expect((request.request.body as { groupId: string }).groupId).toBe(GROUP_ID);
    });

    it("un 400 por campo «name» se ve sobre su campo y el diálogo sigue abierto", async () => {
        const env = await open("/listas", LIST_TABLE(listPage(threeLists())));
        const dialog = await openDialog(env);
        fillIn(dialog, "Nombre", "Súper", env.fixture);
        byTestId(dialog, "new-list-submit")?.click();
        await settle(env.fixture);
        const { body, init } = failure(400, "invalid_request", [
            { field: "name", message: "Must be at most 120 characters." },
        ]);
        posts(env)[0]?.flush(body, init);
        await settle(env.fixture);
        expect(text(dialog.querySelector("zx-text-field"))).toContain("120 caracteres");
        expect(document.querySelector("zx-new-list-dialog")).not.toBeNull();
    });

    it("403 muestra su frase y descarta el hogar activo", async () => {
        const env = await open("/listas", LIST_TABLE(listPage(threeLists())));
        const dialog = await openDialog(env);
        fillIn(dialog, "Nombre", "Súper", env.fixture);
        byTestId(dialog, "new-list-submit")?.click();
        await settle(env.fixture);
        const { body, init } = failure(403, "forbidden");
        posts(env)[0]?.flush(body, init);
        await settle(env.fixture);
        expect(text(byTestId(dialog, "new-list-error"))).toBe("No tienes permiso para crear listas en este hogar.");
        expect(TestBed.inject(ActiveGroup).activeId()).toBeNull();
    });

    it.each([
        [429, "too_many_requests"],
        [500, "internal_server_error"],
        [503, "service_unavailable"],
    ] as const)("%s dice que no se pudo confirmar, ofrece «Ver listas» y no reintenta", async (status, code) => {
        const env = await open("/listas", LIST_TABLE(listPage(threeLists())));
        const dialog = await openDialog(env);
        fillIn(dialog, "Nombre", "Súper", env.fixture);
        byTestId(dialog, "new-list-submit")?.click();
        await settle(env.fixture);
        const { body, init } = failure(status, code);
        posts(env)[0]?.flush(body, init);
        await settle(env.fixture);
        expect(text(byTestId(dialog, "new-list-error"))).toBe(
            "No se pudo confirmar. Revisa tus listas antes de intentar de nuevo.",
        );
        expect(text(byTestId(dialog, "view-lists"))).toBe("Ver listas");
        await sleep(50);
        expect(posts(env)).toHaveLength(0);
        byTestId(dialog, "view-lists")?.click();
        await sleep(300);
        await settle(env.fixture);
        expect(env.http.match((r) => r.url === LISTS_URL && r.method === "GET")).toHaveLength(1);
    });

    it("un error de red tampoco se reintenta solo", async () => {
        const env = await open("/listas", LIST_TABLE(listPage(threeLists())));
        const dialog = await openDialog(env);
        fillIn(dialog, "Nombre", "Súper", env.fixture);
        byTestId(dialog, "new-list-submit")?.click();
        await settle(env.fixture);
        posts(env)[0]?.error(new ProgressEvent("error"));
        await settle(env.fixture);
        expect(text(byTestId(dialog, "new-list-error"))).toContain("No se pudo confirmar.");
        expect(posts(env)).toHaveLength(0);
    });

    it("el botón no aparece con lector", async () => {
        const env = await open("/listas", LIST_TABLE(listPage(threeLists())), { role: "READER" });
        expect(byTestId(env.el, "new-list")).toBeNull();
    });
});

describe("NewListDialog: tope (F66)", () => {
    it("si el hogar se llena con el diálogo abierto, el envío queda inactivo con su motivo y no envía", async () => {
        const version = signal(0);
        let used = 99;
        TestBed.overrideProvider(LimitsService, {
            useValue: {
                version,
                mine: () => Promise.resolve({ writes: null, resources: [] }),
                household: () => Promise.resolve({ resources: [{ resource: "shopping_lists", used, limit: 100 }] }),
            },
        });
        const env = await open("/listas", LIST_TABLE(listPage(threeLists())));
        const dialog = await openDialog(env);
        const button = must(byTestId(dialog, "new-list-submit"));
        expect(button.getAttribute("aria-disabled")).toBeNull();
        used = 100;
        version.set(1);
        await settle(env.fixture);
        expect(button.getAttribute("aria-disabled")).toBe("true");
        const reason = document.getElementById(button.getAttribute("aria-describedby") ?? "-");
        expect(text(reason)).toContain("El hogar llegó al máximo de 100 listas abiertas.");
        fillIn(dialog, "Nombre", "Despensa", env.fixture);
        button.click();
        await settle(env.fixture);
        expect(posts(env)).toHaveLength(0);
    });
});
