import { TestBed, type ComponentFixture } from "@angular/core/testing";
import { HttpTestingController } from "@angular/common/http/testing";
import { provideRouter } from "@angular/router";
import { ANA_ID, GROUP_ID, LUIS_ID } from "@app/core/groups/group-fixtures";
import { ToastService } from "@app/shared";
import { query, spacedText } from "@app/testing/dom";
import { baseProviders, failure, GROUPS_URL, resetBody, settle, testAuth } from "./groups-testing";
import { PendingInvitationsComponent } from "./pending-invitations.component";

const URL = `${GROUPS_URL}/${GROUP_ID}/invitaciones`;
const item = (id: string, userId = ANA_ID, name = "Ana Gómez") => ({
    id,
    role: "READER",
    createdAt: "2026-12-29T12:00:00.000Z",
    expiresAt: "2027-01-05T12:00:00.000Z",
    createdBy: { userId, name },
});
const toasts = () =>
    TestBed.inject(ToastService)
        .toasts()
        .map((toast) => toast.message);

async function setup(accept = true) {
    const confirm = vi.fn().mockResolvedValue(accept);
    TestBed.configureTestingModule({ providers: [provideRouter([]), ...baseProviders(testAuth(), confirm)] });
    const fixture: ComponentFixture<PendingInvitationsComponent> = TestBed.createComponent(PendingInvitationsComponent);
    fixture.componentRef.setInput("groupId", GROUP_ID);
    document.body.append(fixture.nativeElement as HTMLElement);
    await settle(fixture);
    const el = fixture.nativeElement as HTMLElement;
    const http = TestBed.inject(HttpTestingController);
    return {
        fixture,
        el,
        http,
        confirm,
        rows: () => [...el.querySelectorAll("li")],
        liveRows: () => [...el.querySelectorAll("li:not(.zx-item-out)")].map((row) => spacedText(row)),
        heading: () => query(el, "h2"),
        async load(data: object[]) {
            http.expectOne(URL).flush({ data });
            await settle(fixture);
        },
        async revoke(index = 0) {
            el.querySelectorAll("li button")[index].dispatchEvent(new Event("click"));
            await settle(fixture);
        },
    };
}

afterEach(() => {
    TestBed.inject(ToastService).clear();
    resetBody();
});

describe("PendingInvitationsComponent", () => {
    it("muestra esqueleto y luego el vacío", async () => {
        const v = await setup();
        expect(v.el.querySelector("zx-skeleton")).not.toBeNull();
        await v.load([]);
        expect(v.el.querySelector("zx-skeleton")).toBeNull();
        expect(v.el.textContent).toContain("No hay invitaciones pendientes.");
    });

    it("el error es propio de la sección y «Reintentar» repite la consulta", async () => {
        const v = await setup();
        const { body, init } = failure(500, "internal_server_error");
        v.http.expectOne(URL).flush(body, init);
        await settle(v.fixture);
        [...v.el.querySelectorAll("button")].find((b) => b.textContent.trim() === "Reintentar")?.click();
        await v.load([item("a")]);
        expect(v.rows()).toHaveLength(1);
    });

    it("cada fila dice rol, quién la creó, fechas y «Revocar»", async () => {
        const v = await setup();
        await v.load([item("a"), item("b", LUIS_ID, "Luis Pérez")]);
        const [own, other] = v.rows().map((row) => spacedText(row));
        expect(own).toContain("Lector Creada por ti");
        expect(own).toMatch(/Creada el 29 dic\.? 2026 · Vence el 5 ene\.? 2027/);
        expect(own).toContain("Revocar");
        expect(other).toContain("Creada por Luis Pérez");
    });

    it("revocar pide confirmación, quita la fila con 204, recarga y avisa", async () => {
        const v = await setup();
        await v.load([item("a"), item("b", LUIS_ID, "Luis Pérez")]);
        await v.revoke();
        expect(v.confirm.mock.calls[0]?.[0]).toMatchObject({
            title: "¿Revocar la invitación?",
            message: "El enlace y el código dejarán de funcionar.",
            confirmLabel: "Revocar",
        });
        v.http.expectOne(`${URL}/a`).flush(null, { status: 204, statusText: "No Content" });
        await settle(v.fixture);
        expect(v.liveRows()).toHaveLength(1);
        expect(v.liveRows()[0]).toContain("Creada por Luis Pérez");
        expect(toasts()).toContain("Invitación revocada.");
        expect(document.activeElement).toBe(v.heading());
        await v.load([item("b", LUIS_ID, "Luis Pérez"), item("c")]);
        expect(v.liveRows()).toHaveLength(2);
        expect(v.liveRows().join(" ")).toContain("Creada por ti");
        expect(v.el.querySelector("zx-skeleton")).toBeNull();
    });

    it("cada «Revocar» tiene un nombre accesible distinto aunque las fechas coincidan", async () => {
        const v = await setup();
        await v.load([item("a"), item("b")]);
        const names = [...v.el.querySelectorAll("li button")].map((b) => b.getAttribute("aria-label"));
        expect(names[0]).toMatch(/^Revocar la invitación 1 del 29 dic\.? 2026$/);
        expect(names[1]).toMatch(/^Revocar la invitación 2 del 29 dic\.? 2026$/);
    });

    it("sin confirmar no llama al servidor", async () => {
        const v = await setup(false);
        await v.load([item("a")]);
        await v.revoke();
        v.http.expectNone(`${URL}/a`);
        expect(query(v.el, "li button").hasAttribute("aria-disabled")).toBe(false);
    });

    it("con 404 avisa y recarga", async () => {
        const v = await setup();
        await v.load([item("a")]);
        await v.revoke();
        const { body, init } = failure(404, "not_found");
        v.http.expectOne(`${URL}/a`).flush(body, init);
        await settle(v.fixture);
        expect(toasts()).toContain("Esa invitación ya no existe.");
        expect(document.activeElement).toBe(v.heading());
        await v.load([]);
        expect(v.el.textContent).toContain("No hay invitaciones pendientes.");
    });

    it("con otro error la fila permanece con el mensaje", async () => {
        const v = await setup();
        await v.load([item("a")]);
        await v.revoke();
        const { body, init } = failure(500, "internal_server_error");
        v.http.expectOne(`${URL}/a`).flush(body, init);
        await settle(v.fixture);
        expect(v.rows()).toHaveLength(1);
        expect(query(v.rows()[0] as Element, "zx-alert").textContent).toContain("Algo salió mal de nuestro lado.");
    });
});
