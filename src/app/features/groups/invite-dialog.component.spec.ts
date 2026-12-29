import { TestBed } from "@angular/core/testing";
import { AuthService } from "@app/core/auth";
import { LimitsService } from "@app/core/limits/limits.service";
import { ANA_ID, group, GROUP_ID, LUIS_ID, trio } from "@app/core/groups/group-fixtures";
import { ModalOutcome, ToastService, type ModalEvent } from "@app/shared";
import { query, spacedText } from "@app/testing/dom";
import { failure, GROUPS_URL, mountDialog, resetBody, settle, testAuth } from "./groups-testing";
import { InviteDialogComponent } from "./invite-dialog.component";

const MEMBERS_URL = `${GROUPS_URL}/${GROUP_ID}/miembros`;
const URL = `${GROUPS_URL}/${GROUP_ID}/invitaciones`;
const CODE = "ABCD-EFGH-JKMN";
const CREATED = {
    id: "i1",
    code: CODE,
    role: "MEMBER",
    createdAt: "2026-12-29T12:00:00.000Z",
    expiresAt: "2027-01-05T12:00:00.000Z",
};
const toasts = () =>
    TestBed.inject(ToastService)
        .toasts()
        .map((toast) => toast.message);

const originalShare = Object.getOwnPropertyDescriptor(navigator, "share");
const originalClipboard = Object.getOwnPropertyDescriptor(navigator, "clipboard");

function stub(name: "share" | "clipboard", value: unknown) {
    Object.defineProperty(navigator, name, { value, configurable: true });
}

async function setup(me = ANA_ID, id = GROUP_ID) {
    const v = mountDialog(InviteDialogComponent, { id }, "MEMBER", [
        { provide: AuthService, useValue: testAuth("MEMBER", me) },
    ]);
    const events: ModalEvent[] = [];
    TestBed.inject(ModalOutcome).events.subscribe((event) => events.push(event));
    await settle(v.fixture);
    if (id === GROUP_ID) {
        v.http.expectOne(`${GROUPS_URL}/${GROUP_ID}`).flush(group());
        v.http.expectOne(MEMBERS_URL).flush({ data: trio() });
        await settle(v.fixture);
    }
    return { ...v, events };
}

type Env = Awaited<ReturnType<typeof setup>>;

const button = (v: Env, label: string) =>
    [...v.el.querySelectorAll("button")].find((b) => b.textContent.trim() === label);

async function create(v: Env, body: object = CREATED, status = 201, headers = {}) {
    await v.submit();
    const request = v.http.expectOne(URL);
    request.flush(body, { status, statusText: "s", headers });
    await settle(v.fixture);
    return request;
}

function flushLimits(v: Env, household: object[]) {
    v.http
        .match((r) => r.url === `/api/v1/grupos/${GROUP_ID}/limites`)
        .forEach((r) => {
            r.flush({ resources: household });
        });
    v.http
        .match((r) => r.url === "/api/v1/limites")
        .forEach((r) => {
            r.flush({ resources: [], writes: null });
        });
}

beforeEach(() => {
    sessionStorage.clear();
    localStorage.clear();
});

afterEach(() => {
    TestBed.inject(ToastService).clear();
    resetBody();
    for (const [name, original] of [
        ["share", originalShare],
        ["clipboard", originalClipboard],
    ] as const) {
        if (original) {
            Object.defineProperty(navigator, name, original);
        } else {
            Reflect.deleteProperty(navigator, name);
        }
    }
});

describe("InviteDialogComponent", () => {
    it("ofrece «Miembro» (por defecto) o «Lector» con lo que permite cada uno, nunca administrador", async () => {
        const v = await setup();
        expect(query(v.el, "h2").textContent.trim()).toBe("Invitar al hogar");
        expect(v.el.textContent).toContain("Crea un enlace para que una persona se una a Familia Gómez.");
        const radios = [...v.el.querySelectorAll<HTMLInputElement>("input[type='radio']")];
        expect(radios.map((radio) => [radio.value, radio.checked])).toEqual([
            ["MEMBER", true],
            ["READER", false],
        ]);
        expect(spacedText(query(v.el, "fieldset"))).toContain("Miembro Miembro: registra y consulta.");
        expect(spacedText(query(v.el, "fieldset"))).toContain("Lector Lector: solo consulta.");
        expect(v.el.textContent).not.toContain("Administrador");
        expect(button(v, "Crear invitación")).toBeDefined();
        expect(v.fixture.componentInstance.hasUnsavedChanges()).toBe(false);
        radios[1]?.dispatchEvent(new Event("change"));
        expect(v.fixture.componentInstance.hasUnsavedChanges()).toBe(true);
    });

    it("al crear muestra código, enlace, rol, vencimiento y los avisos, y avisa al detalle", async () => {
        const v = await setup();
        const request = await create(v);
        expect(request.request.body).toEqual({ role: "MEMBER" });
        const result = query(v.el, "[data-testid='invitation-result']");
        expect(query(result, "h3").textContent.trim()).toBe("Invitación lista");
        expect(document.activeElement).toBe(query(result, "h3"));
        expect((query(result, "input") as HTMLInputElement).value).toBe(CODE);
        expect((query(result, "textarea") as HTMLTextAreaElement).value).toBe(
            `${window.location.origin}/invitacion#codigo=${CODE}`,
        );
        expect(query(result, "input").hasAttribute("readonly")).toBe(true);
        expect(result.textContent).toContain("Rol: Miembro.");
        expect(result.textContent).toMatch(/Sirve para una sola persona y vence el 5 ene\.? 2027\./);
        expect(result.textContent).toContain("Solo se muestra ahora. Si lo pierdes, revócala y crea otra.");
        expect(v.events).toEqual([{ type: "invitation-saved", id: GROUP_ID }]);
        expect(v.fixture.componentInstance.hasUnsavedChanges()).toBe(false);
        expect(JSON.stringify([Object.entries(localStorage), Object.entries(sessionStorage)])).not.toContain(CODE);
        expect(window.location.href).not.toContain(CODE);
    });

    it("copia el enlace y el código y avisa", async () => {
        const writeText = vi.fn<(text: string) => Promise<void>>().mockResolvedValue(undefined);
        stub("clipboard", { writeText });
        const v = await setup();
        await create(v);
        button(v, "Copiar código")?.click();
        button(v, "Copiar enlace")?.click();
        await settle(v.fixture);
        expect(writeText.mock.calls.map(([text]) => text)).toEqual([
            CODE,
            `${window.location.origin}/invitacion#codigo=${CODE}`,
        ]);
        expect(toasts()).toContain("Copiado.");
        await vi.waitFor(() => {
            expect(query(v.el, "[data-testid='invite-announcement']").textContent.trim()).toBe("Copiado.");
        });
    });

    it("si el portapapeles falla deja el valor seleccionado y avisa", async () => {
        stub("clipboard", { writeText: vi.fn().mockRejectedValue(new Error("denied")) });
        const v = await setup();
        await create(v);
        button(v, "Copiar código")?.click();
        await settle(v.fixture);
        const field = query(v.el, "[data-testid='invitation-result'] input") as HTMLInputElement;
        expect(document.activeElement).toBe(field);
        expect([field.selectionStart, field.selectionEnd]).toEqual([0, CODE.length]);
        expect(toasts()).toContain("No pudimos copiar. Selecciona el texto y cópialo.");
    });

    it("«Compartir» solo existe con navigator.share, comparte el enlace y cancelar no es un error", async () => {
        const share = vi.fn().mockRejectedValue(Object.assign(new Error("cancel"), { name: "AbortError" }));
        stub("share", share);
        const v = await setup();
        await create(v);
        button(v, "Compartir")?.click();
        await settle(v.fixture);
        expect(share).toHaveBeenCalledWith({
            title: "Invitación a un hogar",
            url: `${window.location.origin}/invitacion#codigo=${CODE}`,
        });
        expect(toasts()).toEqual([]);
    });

    it("sin navigator.share no hay «Compartir»", async () => {
        stub("share", undefined);
        const v = await setup();
        await create(v);
        expect(button(v, "Compartir")).toBeUndefined();
    });

    it("quien no administra ve que solo el administrador puede invitar", async () => {
        const v = await setup(LUIS_ID);
        expect(v.el.textContent).toContain("Solo el administrador del hogar puede invitar.");
        expect(button(v, "Crear invitación")).toBeUndefined();
    });

    it("con 404 no encuentra el grupo", async () => {
        const v = await setup(ANA_ID, "no-es-uuid");
        expect(v.el.textContent).toContain("No encontramos este grupo");
        v.http.expectNone(MEMBERS_URL);
    });

    it.each([403, 404])("si el grupo responde %i no lo encuentra", async (status) => {
        const v = mountDialog(InviteDialogComponent, { id: GROUP_ID }, "MEMBER", [
            { provide: AuthService, useValue: testAuth("MEMBER", ANA_ID) },
        ]);
        await settle(v.fixture);
        const { body, init } = failure(status, status === 403 ? "forbidden" : "not_found");
        v.http.expectOne(`${GROUPS_URL}/${GROUP_ID}`).flush(body, init);
        v.http.match(MEMBERS_URL);
        await settle(v.fixture);
        expect(v.el.textContent).toContain("No encontramos este grupo");
        expect(v.el.querySelector("form")).toBeNull();
    });

    it.each([
        ["household_invitations", 10, "El hogar llegó al máximo de 10 invitaciones pendientes. Revoca alguna"],
        ["household_members", 20, "El hogar llegó al máximo de 20 miembros."],
    ])("un 409 limit_reached de %s conserva el formulario", async (resource, limit, message) => {
        const v = await setup();
        await create(
            v,
            {
                error: {
                    code: "limit_reached",
                    message: "x",
                    details: [{ field: "limit", message: "x", resource, limit }],
                },
            },
            409,
        );
        expect(v.el.textContent).toContain(message);
        expect(v.el.querySelector("form")).not.toBeNull();
    });

    it.each([
        ["household_invitations", 8, 10, "8 de 10 invitaciones pendientes. Quedan 2.", null],
        ["household_members", 16, 20, "16 de 20 miembros en este hogar. Quedan 4.", null],
        ["household_invitations", 10, 10, "máximo de 10 invitaciones pendientes", "true"],
        ["household_members", 20, 20, "máximo de 20 miembros", "true"],
    ])("con %s en %i de %i avisa o bloquea", async (resource, used, limit, message, disabled) => {
        TestBed.overrideProvider(LimitsService, { useFactory: () => new LimitsService(), deps: [] });
        const v = await setup();
        flushLimits(v, [{ resource, used, limit }]);
        await settle(v.fixture);
        expect(query(v.el, "[data-testid='limit-notice']").textContent).toContain(message);
        expect(button(v, "Crear invitación")?.getAttribute("aria-disabled")).toBe(disabled);
    });

    it("un 500 se explica sin perder el formulario y un 403 retira el acceso", async () => {
        const v = await setup();
        const error = failure(500, "internal_server_error");
        await create(v, error.body, 500);
        expect(v.el.textContent).toContain("Algo salió mal de nuestro lado.");
        await create(v, failure(403, "forbidden").body, 403);
        expect(v.el.textContent).toContain("Solo el administrador del hogar puede invitar.");
    });
});
