import { expect, type Locator, type Page } from "@playwright/test";
import type { TestUser } from "./users";

export const SESSION_KEY = "zx.session";

// El aviso de correo sin confirmar sale en toda cuenta nueva y movería la geometría de las pruebas de Inicio.
export async function hideVerifyBanner(page: Page): Promise<void> {
    await page.addInitScript(() => {
        sessionStorage.setItem("zx.verify-banner", "off");
    });
}

export async function openLogin(page: Page, query = "", options: { banner?: boolean } = {}): Promise<void> {
    if (!options.banner) {
        await hideVerifyBanner(page);
    }
    await page.goto(`/acceso${query}`);
    await expect(page.getByRole("tab", { name: "Iniciar sesión" })).toHaveAttribute("aria-selected", "true");
}

export async function openRegister(page: Page): Promise<void> {
    await hideVerifyBanner(page);
    await page.goto("/acceso?modo=registro");
    await expect(page.getByRole("tab", { name: "Crear cuenta" })).toHaveAttribute("aria-selected", "true");
}

export async function fillLogin(page: Page, email: string, password: string): Promise<void> {
    await page.getByLabel("Correo electrónico").fill(email);
    await page.getByLabel("Contraseña", { exact: true }).fill(password);
}

export async function fillRegister(page: Page, user: TestUser): Promise<void> {
    await page.getByLabel("Nombre completo").fill(user.name);
    await page.getByLabel("Correo electrónico").fill(user.email);
    await page.getByLabel("Contraseña", { exact: true }).fill(user.password);
}

export const REMEMBER_LABEL = "Mantener sesión iniciada en este equipo";

export async function signIn(
    page: Page,
    user: TestUser,
    options: { remember?: boolean; banner?: boolean } = {},
): Promise<void> {
    await openLogin(page, "", { banner: options.banner });
    await fillLogin(page, user.email, user.password);
    if (options.remember) {
        await page.getByLabel(REMEMBER_LABEL).check();
    }
    await page.getByRole("button", { name: "Entrar a Zaldeo", exact: true }).click();
    await expect(greeting(page, user)).toBeVisible();
}

export function storedSession(page: Page): Promise<{ accessToken: string; expiresAt: number } | null> {
    return page.evaluate((key) => {
        const raw = sessionStorage.getItem(key);
        return raw ? (JSON.parse(raw) as { accessToken: string; expiresAt: number }) : null;
    }, SESSION_KEY);
}

export function trackConsole(page: Page): string[] {
    const messages: string[] = [];
    page.on("console", (message) => messages.push(message.text()));
    page.on("pageerror", (error) => messages.push(error.message));
    return messages;
}

export const DESKTOP_MIN_WIDTH = 1024;

export function isDesktop(page: Page): boolean {
    return (page.viewportSize()?.width ?? 0) >= DESKTOP_MIN_WIDTH;
}

export async function openUserMenu(page: Page, user: TestUser): Promise<void> {
    const trigger = page.getByRole("button", { name: `Menú de cuenta de ${user.name}` });
    await trigger.click();
    await expect(trigger).toHaveAttribute("aria-expanded", "true");
}

const HOUSEHOLD_SECTIONS = ["Gastos del grupo", "Balances", "Liquidaciones", "Deudas del hogar", "Listas compartidas"];
const DESKTOP_LINKS = ["Inicio", "Cuentas", "Movimientos", "Pagos", "Hogar", "Contactos"];
// «Pagos» y «Hogar» son un solo enlace de la barra; el resto de sus vistas se alcanza desde ellos.
const HOUSEHOLD_PATHS: Partial<Record<string, string>> = {
    "Gastos del grupo": "/gastos-grupo",
    Balances: "/balances",
    Liquidaciones: "/liquidaciones",
    "Deudas del hogar": "/deudas",
    "Listas compartidas": "/listas",
    Préstamos: "/prestamos",
    Inversiones: "/inversiones",
    Presupuestos: "/presupuestos",
    "Reportes del hogar": "/reportes-hogar",
    Actividad: "/actividad",
};
const MOBILE_TABS: Record<string, string> = {
    Inicio: "Inicio",
    Cuentas: "Cuentas",
    Movimientos: "Movimientos",
    "Grupo familiar": "Hogar",
};

export const mainNav = (page: Page) => page.getByRole("navigation", { name: "Navegación principal" });
export const mobileNav = (page: Page) => page.getByRole("navigation", { name: "Navegación móvil" });

export async function openMoreSheet(page: Page): Promise<Locator> {
    const more = mobileNav(page).getByRole("button", { name: "Más" });
    await more.click();
    const sheet = page.getByRole("dialog", { name: "Más secciones" });
    await expect(sheet).toBeVisible();
    return sheet;
}

// El enlace de un destino por la navegación real: la barra y las pestañas de Pagos en escritorio; la barra, la hoja «Más» y las pestañas de Pagos en móvil.
// Las vistas del hogar cuelgan del enlace «Hogar» (se activa en todas ellas); `goToNav` las abre por su ruta y los pills del detalle de grupo se recorren en `household-access`.
export async function navLink(page: Page, label: string): Promise<Locator> {
    if (isDesktop(page)) {
        if (DESKTOP_LINKS.includes(label)) {
            return mainNav(page).getByRole("link", { name: label, exact: true });
        }
        // Los reportes propios no cuelgan de la barra: se entra desde la cabecera de Movimientos.
        if (label === "Mis reportes") {
            await page.goto("/movimientos");
            return page.getByTestId("view-my-reports");
        }
        if (label === "Cortes y pagos") {
            return mainNav(page).getByRole("link", { name: "Pagos", exact: true });
        }
        if (label === "Pagos recurrentes") {
            await mainNav(page).getByRole("link", { name: "Pagos", exact: true }).click();
            await expect(page).toHaveURL("/cortes");
            return page.getByRole("tab", { name: "Pagos recurrentes" }).filter({ visible: true });
        }
        if (label === "Grupo familiar" || label in HOUSEHOLD_PATHS) {
            return mainNav(page).getByRole("link", { name: "Hogar", exact: true });
        }
        if (label === "Perfil" || label === "Administración" || label === "Novedades") {
            await page.getByRole("button", { name: /^Menú de cuenta de / }).click();
            const name = label === "Perfil" ? "Mi perfil y preferencias" : label;
            return page.getByRole("dialog", { name: "Menú de cuenta" }).getByRole("link", { name });
        }
        if (label === "Notificaciones") {
            return page.getByRole("button", { name: /^Notificaciones/ });
        }
        throw new Error(`Destino sin ruta de escritorio: ${label}`);
    }
    if (label in MOBILE_TABS) {
        return mobileNav(page).getByRole("link", { name: MOBILE_TABS[label], exact: true });
    }
    if (HOUSEHOLD_SECTIONS.includes(label)) {
        return mobileNav(page).getByRole("link", { name: "Hogar", exact: true });
    }
    const sheet = await openMoreSheet(page);
    if (label === "Cortes y pagos") {
        await sheet.getByRole("link", { name: "Pagos recurrentes", exact: true }).click();
        await expect(page).toHaveURL("/pagos-recurrentes");
        return page.getByRole("tab", { name: "Cortes y pagos" }).filter({ visible: true });
    }
    return label === "Notificaciones"
        ? sheet.getByRole("link", { name: /^Notificaciones/ })
        : sheet.getByRole("link", { name: label, exact: true });
}

// Comprueba el destino activo por la navegación real y cierra el menú u hoja que hubo que abrir.
export async function expectNavCurrent(page: Page, label: string): Promise<void> {
    const link = await navLink(page, label);
    await expect(link).toHaveAttribute("aria-current", "page");
    if (await link.evaluate((element) => element.closest("[role='dialog']") !== null)) {
        await page.keyboard.press("Escape");
        await expect(page.getByRole("dialog")).toHaveCount(0);
    }
}

// Sin selector de hogar, el hogar activo cambia al abrir el detalle de un grupo desde la lista; después vuelve a la vista de origen para comprobar que muestra el otro hogar.
export async function selectHousehold(page: Page, option: string | { label: string }): Promise<void> {
    const origin = new URL(page.url());
    await page.goto("/grupo");
    const link =
        typeof option === "string"
            ? page.locator(`a[data-testid="group-detail-link"][href$="/grupo/${option}"]`)
            : page.getByRole("article", { name: option.label, exact: true }).getByTestId("group-detail-link");
    await link.click();
    await expect(page).toHaveURL(/\/grupo\/[0-9a-f-]{36}$/);
    await page.goto(`${origin.pathname}${origin.search}`);
}

export async function goToNav(page: Page, label: string): Promise<void> {
    const path = HOUSEHOLD_PATHS[label];
    if (path !== undefined && (isDesktop(page) || HOUSEHOLD_SECTIONS.includes(label))) {
        await page.goto(path);
        return;
    }
    await (await navLink(page, label)).click();
}

export async function goToProfile(page: Page): Promise<void> {
    await goToNav(page, "Perfil");
    await expect(page).toHaveURL("/perfil");
}

export async function goHome(page: Page): Promise<void> {
    await goToNav(page, "Inicio");
}

export async function signOut(page: Page, user: TestUser): Promise<void> {
    if (isDesktop(page)) {
        await openUserMenu(page, user);
        await page
            .getByRole("dialog", { name: "Menú de cuenta" })
            .getByRole("button", { name: "Cerrar sesión" })
            .click();
    } else {
        await goToProfile(page);
        await page.getByRole("main").getByRole("button", { name: "Cerrar sesión" }).last().click();
    }
}

export async function openBell(page: Page): Promise<void> {
    await page.getByRole("button", { name: /^Notificaciones/ }).click();
}

export async function mockUnreadCount(page: Page, unreadCount: number): Promise<void> {
    await page.route("**/api/v1/notificaciones/no-leidas", async (route) => {
        await route.fulfill({ json: { unreadCount } });
    });
}

export async function goToAccounts(page: Page): Promise<void> {
    await goToNav(page, "Cuentas");
    await expect(page).toHaveURL("/cuentas");
}

export function greeting(page: Page, user: TestUser) {
    return page.getByRole("heading", { level: 1 }).or(page.getByTestId("hero-kicker")).filter({ hasText: user.name });
}
