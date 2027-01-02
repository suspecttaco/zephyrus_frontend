import { isDevMode } from "@angular/core";

const ID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi;
const MATRIX_PARAMS = /;[^/()]*/g;
const LOCAL_HOSTS = ["localhost", "127.0.0.1", "[::1]"];

// La query y el fragmento pueden llevar tokens y códigos de invitación; los identificadores apuntan a datos de alguien.
export function analyticsUrl(url: string): string {
    const { origin, pathname } = new URL(url);
    return `${origin}${pathname.replace(MATRIX_PARAMS, "").replace(ID, "[id]")}`;
}

export function reportsVisits(hostname: string, dev: boolean): boolean {
    return !dev && !LOCAL_HOSTS.includes(hostname);
}

// Carga diferida: no pesa en el arranque ni se pide el script fuera de un despliegue.
export async function startWebAnalytics(): Promise<void> {
    if (!reportsVisits(location.hostname, isDevMode())) {
        return;
    }
    const { inject } = await import("@vercel/analytics");
    inject({ mode: "production", beforeSend: (event) => ({ ...event, url: analyticsUrl(event.url) }) });
}
