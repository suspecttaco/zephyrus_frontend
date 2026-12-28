import { Dialog } from "@angular/cdk/dialog";
import { TestBed } from "@angular/core/testing";
import { spacedText } from "@app/testing/dom";
import {
    allByTestId,
    byTestId,
    failure,
    ME_URL,
    must,
    press,
    resetBody,
    sessionAdmin,
    settle,
    setup,
    sleep,
    toastMessages,
    type Env,
} from "../admin-testing";
import { supportPage, supportRequest } from "./support-fixtures";

const LIST = "/api/v1/soporte/solicitudes";

afterEach(() => {
    resetBody();
});

const lists = (env: Env) => env.http.match((request) => request.url === LIST);
const cards = (env: Env) => allByTestId(env.root, "support-request");

async function answerList(env: Env, body: object, status = 200) {
    const [request] = lists(env);
    if (status === 200) {
        request.flush(body);
    } else {
        const { body: error, init } = failure(status);
        request.flush(error, init);
    }
    await settle(env.fixture);
    return request;
}

describe("Soporte: historial (R1, R2, R10)", () => {
    it("pide la primera página de 20, con esqueleto y luego las solicitudes con todos sus datos", async () => {
        const env = await setup({ url: "/administracion/soporte" });
        expect(spacedText(must(env.root.querySelector("zx-skeleton")))).toContain("Cargando solicitudes…");
        const request = await answerList(
            env,
            supportPage([
                supportRequest({ reason: "<b>no es HTML</b> y es el motivo" }),
                supportRequest({
                    id: "44444444-4444-4444-8444-444444444402",
                    status: "FAILED",
                    failureReason: "email_taken",
                    closedAt: "2026-12-16T16:00:00.000Z",
                }),
            ]),
        );
        expect(request.request.params.toString()).toBe("page=1&limit=20");
        expect(byTestId(env.root, "section-tab-soporte")?.getAttribute("aria-selected")).toBe("true");
        const first = spacedText(cards(env)[0]);
        for (const part of [
            "Cambio de correo",
            "Esperando confirmación",
            "Luis Prueba · luis@example.com",
            "Ana Administradora",
            "nuevo@example.com",
            "16 dic 2026, 09:00",
            "18 dic 2026, 09:00",
        ]) {
            expect(first).toContain(part);
        }
        const reason = must(cards(env)[0].querySelector("[data-testid=request-reason]"));
        expect(reason.textContent.trim()).toBe("<b>no es HTML</b> y es el motivo");
        expect(reason.querySelector("b")).toBeNull();
        expect(spacedText(cards(env)[1])).toContain("No se completó Persona");
        expect(spacedText(cards(env)[1])).toContain("Ese correo ya está en uso.");
        expect(byTestId(cards(env)[1], "cancel-request")).toBeNull();
    });

    it("sin solicitudes: «Todavía no hay solicitudes»; filtrado: ofrece «Quitar filtro»", async () => {
        const env = await setup({ url: "/administracion/soporte" });
        await answerList(env, supportPage([]));
        expect(env.root.textContent).toContain("Todavía no hay solicitudes");
        await env.harness.navigateByUrl("/administracion/soporte?estado=APPLIED");
        await settle(env.fixture);
        const request = await answerList(env, supportPage([]));
        expect(request.request.params.toString()).toBe("page=1&estado=APPLIED&limit=20");
        expect(env.root.textContent).toContain("No hay solicitudes con ese estado");
        must(byTestId(env.root, "clear-filter")).click();
        await settle(env.fixture);
        expect(env.router.url).toBe("/administracion/soporte");
    });

    it("el filtro y la página viven en la URL", async () => {
        const env = await setup({ url: "/administracion/soporte?pagina=2" });
        const first = await answerList(env, supportPage([supportRequest()], { page: 2, totalPages: 3 }));
        expect(first.request.params.get("page")).toBe("2");
        const select = must(env.root.querySelector<HTMLSelectElement>("[data-testid=status-filter] select"));
        select.value = "SCHEDULED";
        select.dispatchEvent(new Event("change"));
        await settle(env.fixture);
        expect(env.router.url).toBe("/administracion/soporte?estado=SCHEDULED");
    });

    it("un error muestra «Reintentar» y una recarga fallida conserva los datos", async () => {
        const env = await setup({ url: "/administracion/soporte" });
        await answerList(env, {}, 500);
        press(env.root, "Reintentar");
        await settle(env.fixture);
        await answerList(env, supportPage([supportRequest()]));
        must(byTestId(env.root, "refresh")).click();
        await settle(env.fixture);
        await answerList(env, {}, 500);
        expect(cards(env)).toHaveLength(1);
        expect(byTestId(env.root, "reload-failed")).not.toBeNull();
    });

    it("R10: un 403 comprueba el rol y, si lo perdió, sale de Administración", async () => {
        const env = await setup({ url: "/administracion/soporte" });
        await answerList(env, {}, 403);
        env.http.expectOne(ME_URL).flush(sessionAdmin({ role: "MEMBER" }));
        await settle(env.fixture);
        expect(env.router.url).toBe("/");
    });
});

describe("Soporte: cancelar (R9)", () => {
    async function openCancel() {
        const env = await setup({ url: "/administracion/soporte" });
        await answerList(env, supportPage([supportRequest()]));
        must(byTestId(env.root, "cancel-request")).click();
        await settle(env.fixture);
        return env;
    }

    const dialogPress = async (env: Env, label: string) => {
        press(must(document.querySelector("zx-confirm-dialog")), label);
        await vi.waitFor(() => {
            expect(TestBed.inject(Dialog).openDialogs).toHaveLength(0);
        });
        await settle(env.fixture);
    };

    const answerDelete = async (env: Env, status: number) => {
        const request = env.http.expectOne(`${LIST}/${supportRequest().id}`);
        expect(request.request.method).toBe("DELETE");
        if (status === 204) {
            request.flush(null, { status, statusText: "No Content" });
        } else {
            const { body, init } = failure(status);
            request.flush(body, init);
        }
        await settle(env.fixture);
        await sleep(0);
    };

    it("«Volver» no llama a la API", async () => {
        const env = await openCancel();
        await dialogPress(env, "Volver");
        env.http.expectNone(`${LIST}/${supportRequest().id}`);
    });

    it.each([
        [204, "Solicitud cancelada."],
        [404, "Esa solicitud ya estaba cerrada."],
        [409, "Esa solicitud ya estaba cerrada."],
        [500, "No sabemos si se canceló. Revisa las solicitudes antes de repetirlo."],
    ])("con %i avisa «%s» y recarga", async (status, message) => {
        const env = await openCancel();
        await dialogPress(env, "Cancelar solicitud");
        await answerDelete(env, status);
        expect(toastMessages(env)).toContain(message);
        expect(lists(env)).toHaveLength(1);
    });
});
