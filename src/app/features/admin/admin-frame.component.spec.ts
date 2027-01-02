import { query, spacedText } from "@app/testing/dom";
import { auditPage } from "./audit/audit-fixtures";
import {
    answer,
    AUDIT_URL,
    byTestId,
    FEEDBACK_URL,
    must,
    requests,
    resetBody,
    settle,
    setup,
    sleep,
    toastMessages,
    USERS_URL,
} from "./admin-testing";
import { userPage } from "./users/users-fixtures";

afterEach(() => {
    resetBody();
});

describe("AdminFrameComponent", () => {
    it("muestra el título, el subtítulo, el aviso de privacidad y cinco pestañas", async () => {
        const env = await setup();
        expect(query(env.root, "h1").textContent.trim()).toBe("Administración");
        expect(env.root.textContent).toContain(
            "Gestión de usuarios, roles globales, soporte de cuentas, bitácora de auditoría, comentarios y novedades.",
        );
        expect(spacedText(must(byTestId(env.root, "privacy-note")))).toBe(
            "El administrador del sistema no ve las cuentas, los movimientos ni los contactos privados de otras personas, ni los hogares de los que no es miembro.",
        );
        const tabs = [...env.root.querySelectorAll("[role='tab']")];
        expect(tabs.map((tab) => tab.textContent.trim())).toEqual([
            "Usuarios",
            "Bitácora",
            "Comentarios",
            "Soporte",
            "Novedades",
        ]);
        expect(tabs.map((tab) => tab.getAttribute("aria-selected"))).toEqual([
            "true",
            "false",
            "false",
            "false",
            "false",
        ]);
        await answer(env, USERS_URL, userPage([]));
    });

    it("«/administracion» redirige a usuarios y el foco va al título", async () => {
        const env = await setup({ url: "/administracion" });
        expect(env.router.url).toBe("/administracion/usuarios");
        await sleep(20);
        expect(document.activeElement).toBe(query(env.root, "h1"));
        await answer(env, USERS_URL, userPage([]));
    });

    it("la pestaña «Bitácora» navega y descarta los parámetros de la otra pestaña", async () => {
        const env = await setup({ url: "/administracion/usuarios?orden=nombre&pagina=2" });
        await answer(env, USERS_URL, userPage([], { page: 2, totalPages: 2 }));
        (env.root.querySelectorAll("[role='tab']")[1] as HTMLElement).click();
        await settle(env.fixture);
        expect(env.router.url).toBe("/administracion/auditoria");
        const tabs = [...env.root.querySelectorAll("[role='tab']")];
        expect(tabs.map((tab) => tab.getAttribute("aria-selected"))).toEqual([
            "false",
            "true",
            "false",
            "false",
            "false",
        ]);
        await answer(env, AUDIT_URL, auditPage([]));
        (env.root.querySelectorAll("[role='tab']")[0] as HTMLElement).click();
        await settle(env.fixture);
        expect(env.router.url).toBe("/administracion/usuarios");
        await answer(env, USERS_URL, userPage([]));
    });

    it("las flechas cambian de pestaña y el panel referencia a la activa", async () => {
        const env = await setup();
        await answer(env, USERS_URL, userPage([]));
        const [users, audit] = [...env.root.querySelectorAll<HTMLElement>("[role=tab]")];
        users.focus();
        users.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
        await settle(env.fixture);
        expect(env.router.url).toBe("/administracion/auditoria");
        expect(document.activeElement).toBe(audit);
        const panel = env.root.querySelector("[role=tabpanel]");
        expect(panel?.getAttribute("aria-labelledby")).toBe("adm-tab-auditoria");
        expect(audit.getAttribute("aria-controls")).toBe(panel?.id);
        await answer(env, AUDIT_URL, auditPage([]));
    });

    it("calca la cabecera del mockup: título, aviso con candado y pestañas subrayadas", async () => {
        const env = await setup();
        expect(query(env.root, "h1").className).toContain("text-headline-lg");
        const note = must(byTestId(env.root, "privacy-note"));
        expect(note.className).toContain("rounded-lg");
        expect(note.className).toContain("bg-surface-container-low");
        expect(query(note, ".material-symbols-outlined").textContent.trim()).toBe("lock");
        expect(must(byTestId(env.root, "section-tabs")).className).toContain("border-b");
        await answer(env, USERS_URL, userPage([]));
    });
    it.each([
        [3, "3", "Comentarios, 3 nuevos"],
        [1, "1", "Comentarios, 1 nuevo"],
        [99, "99", "Comentarios, 99 nuevos"],
        [100, "99+", "Comentarios, 99+ nuevos"],
    ])("con %i nuevos la pestaña muestra «%s» desde cualquier pestaña (R15)", async (total, badge, label) => {
        const env = await setup({ url: "/administracion/auditoria" });
        const request = await answer(env, FEEDBACK_URL, { data: [], page: 1, limit: 1, total, totalPages: total });
        expect(request.request.params.toString()).toBe("estado=NEW&limit=1");
        const tab = must(byTestId(env.root, "section-tab-comentarios"));
        expect(must(byTestId(tab, "section-tab-badge")).textContent.trim()).toBe(badge);
        expect(tab.getAttribute("aria-label")).toBe(label);
        await answer(env, AUDIT_URL, auditPage([]));
    });

    it.each([200, 500])("con 0 nuevos o la consulta fallida (%s) no hay contador ni aviso (R15)", async (status) => {
        const env = await setup();
        await answer(env, FEEDBACK_URL, { data: [], page: 1, limit: 1, total: 0, totalPages: 0 }, status);
        const tab = must(byTestId(env.root, "section-tab-comentarios"));
        expect(byTestId(tab, "section-tab-badge")).toBeNull();
        expect(tab.getAttribute("aria-label")).toBeNull();
        expect(toastMessages(env)).toEqual([]);
        await answer(env, USERS_URL, userPage([]));
    });

    it("no necesita hogar activo: no pide hogares ni muestra estados de hogar", async () => {
        const env = await setup();
        await answer(env, USERS_URL, userPage([]));
        expect(requests(env, "/api/v1/grupohogares")).toHaveLength(0);
        expect(env.root.textContent).not.toContain("Todavía no tienes un hogar");
    });
});
