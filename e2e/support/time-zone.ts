import { expect, type Page } from "@playwright/test";

export const DEFAULT_ZONE = "America/Mexico_City";
export const ZONES_URL = "**/api/v1/zonas-horarias";
export const MINUS = "\u2212";

export const zoneRow = (page: Page) => page.getByTestId("preferences-time-zone");
export const zoneSelect = (page: Page) => zoneRow(page).locator("select");
export const zoneSearch = (page: Page) => zoneRow(page).getByLabel("Buscar zona");
export const defaultZoneButton = (page: Page) =>
    page.getByRole("button", { name: "Usar la zona por defecto (America/Mexico_City)" });
export const proposal = (page: Page) => page.getByRole("region", { name: "Zona horaria" });

export async function waitForZones(page: Page): Promise<void> {
    await expect(zoneSelect(page)).toBeEnabled();
}

// El día civil que el servidor calcula para una zona, con las mismas reglas de Intl que usa el cliente.
export function civilDayIn(timeZone: string, now = new Date()): string {
    return new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(
        now,
    );
}

export function headerDateIn(timeZone: string, now = new Date()): string {
    return new Intl.DateTimeFormat("es-MX", { timeZone, weekday: "long", day: "numeric", month: "long" })
        .format(now)
        .replace(",", "");
}
