import { query, spacedText } from "@app/testing/dom";
import { auditPage } from "./audit/audit-fixtures";
import {
    answer,
    AUDIT_URL,
    byTestId,
    must,
    requests,
    resetBody,
    settle,
    setup,
    sleep,
    USERS_URL,
} from "./admin-testing";
import { userPage } from "./users/users-fixtures";

afterEach(() => {
    resetBody();
});

describe("AdminFrameComponent", () => {
    it("muestra el título, el subtítulo, el aviso de privacidad y dos pestañas", async () => {
        const env = await setup();
        expect(query(env.root, "h1").textContent.trim()).toBe("Administración");
        expect(env.root.textContent).toContain("Gestión de usuarios, roles globales y bitácora de auditoría.");
        expect(spacedText(must(byTestId(env.root, "privacy-note")))).toBe(
            "El administrador no ve las cuentas, los movimientos ni los contactos privados de otras personas.",
        );
        const tabs = [...env.root.querySelectorAll("[role='tab']")];
        expect(tabs.map((tab) => tab.textContent.trim())).toEqual(["Usuarios", "Bitácora"]);
        expect(tabs.map((tab) => tab.getAttribute("aria-selected"))).toEqual(["true", "false"]);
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
        expect(tabs.map((tab) => tab.getAttribute("aria-selected"))).toEqual(["false", "true"]);
        await answer(env, AUDIT_URL, auditPage([]));
        (env.root.querySelectorAll("[role='tab']")[0] as HTMLElement).click();
        await settle(env.fixture);
        expect(env.router.url).toBe("/administracion/usuarios");
        await answer(env, USERS_URL, userPage([]));
    });

    it("las flechas mueven el foco entre pestañas sin navegar y el panel referencia a la activa", async () => {
        const env = await setup();
        await answer(env, USERS_URL, userPage([]));
        const [users, audit] = [...env.root.querySelectorAll<HTMLElement>("[role='tab']")];
        users.focus();
        users.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
        await settle(env.fixture);
        expect(document.activeElement).toBe(audit);
        expect(env.router.url).toBe("/administracion/usuarios");
        audit.click();
        await settle(env.fixture);
        expect(env.router.url).toBe("/administracion/auditoria");
        const panel = env.root.querySelector("[role='tabpanel']");
        expect(panel?.getAttribute("aria-labelledby")).toBe("adm-tab-auditoria");
        expect(audit.getAttribute("aria-controls")).toBe(panel?.id);
        await answer(env, AUDIT_URL, auditPage([]));
    });

    it("calca la cabecera del mockup: título, aviso con candado y pestañas en caja", async () => {
        const env = await setup();
        expect(query(env.root, "h1").className).toContain("text-headline-lg");
        const note = must(byTestId(env.root, "privacy-note"));
        expect(note.className).toContain("rounded-lg");
        expect(note.className).toContain("bg-surface-container-low");
        expect(query(note, ".material-symbols-outlined").textContent.trim()).toBe("lock");
        expect(must(byTestId(env.root, "section-tabs")).className).toContain("rounded-lg");
        await answer(env, USERS_URL, userPage([]));
    });
    it("no necesita hogar activo: no pide hogares ni muestra estados de hogar", async () => {
        const env = await setup();
        await answer(env, USERS_URL, userPage([]));
        expect(requests(env, "/api/v1/grupohogares")).toHaveLength(0);
        expect(env.root.textContent).not.toContain("Todavía no tienes un hogar");
    });
});
