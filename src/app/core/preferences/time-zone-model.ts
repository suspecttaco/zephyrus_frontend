import { DEFAULT_TIME_ZONE } from "@app/shared/format/format-settings";
import { zoneOffsetMinutes } from "@app/shared/format/civil-date";
import type { CatalogOption } from "./preference-catalogs";

export const TIME_ZONE_PROMPT_KEY = "zx.tz-prompt";

export interface ZoneEntry {
    code: string;
    name: string;
}

const MINUS = "\u2212";

const REGION_LABELS: Record<string, string> = {
    America: "América",
    Europe: "Europa",
    Asia: "Asia",
    Africa: "África",
    Pacific: "Pacífico",
    Atlantic: "Atlántico",
    Indian: "Índico",
    Antarctica: "Antártida",
    Arctic: "Ártico",
    Australia: "Australia",
    UTC: "UTC",
};

const OTHER_REGION = "Otras";

export function regionOf(code: string): string {
    const first = code.split("/")[0] ?? code;
    return REGION_LABELS[first] ?? OTHER_REGION;
}

function spaced(segment: string): string {
    return segment.replaceAll("_", " ");
}

export function cityOf(code: string): string {
    const segments = code.split("/");
    const city = spaced(segments[segments.length - 1] ?? code);
    return segments.length > 2 ? `${city} (${spaced(segments[1] ?? "")})` : city;
}

export function offsetLabel(minutes: number): string {
    if (minutes === 0) {
        return "UTC";
    }
    const abs = Math.abs(minutes);
    const clock = `${String(Math.floor(abs / 60)).padStart(2, "0")}:${String(abs % 60).padStart(2, "0")}`;
    return `UTC${minutes < 0 ? MINUS : "+"}${clock}`;
}

function normalize(text: string): string {
    return text
        .normalize("NFD")
        .replace(/\p{Diacritic}/gu, "")
        .replaceAll(MINUS, "-")
        .toLocaleLowerCase("es-MX")
        .trim();
}

// El desfase se ofrece en las formas que alguien escribiría: «utc-07:00», «-07:00» y «-7».
function offsetSearch(minutes: number): string {
    const sign = minutes < 0 ? "-" : "+";
    const abs = Math.abs(minutes);
    const clock = `${String(Math.floor(abs / 60)).padStart(2, "0")}:${String(abs % 60).padStart(2, "0")}`;
    return `utc${sign}${clock} ${sign}${clock} ${sign}${String(Math.floor(abs / 60))}`;
}

export function zoneOption(entry: ZoneEntry, now: Date): CatalogOption {
    const city = cityOf(entry.code);
    const region = regionOf(entry.code);
    let offset: string | null = null;
    let offsetText = "";
    try {
        const minutes = zoneOffsetMinutes(now, entry.code);
        offset = offsetLabel(minutes);
        offsetText = offsetSearch(minutes);
    } catch {
        // Otra versión de ICU puede no conocer un código nuevo del catálogo: se conserva sin desfase.
    }
    const label = offset === null ? city : city === offset ? city : `${city} · ${offset}`;
    return {
        value: entry.code,
        label,
        group: region,
        search: normalize([city, region, entry.code, entry.name, offsetText].join(" ")),
    };
}

export function buildZoneOptions(entries: readonly ZoneEntry[], now: Date): readonly CatalogOption[] {
    return entries.map((entry) => zoneOption(entry, now));
}

export function matchingZones(options: readonly CatalogOption[], query: string): readonly CatalogOption[] {
    const needle = normalize(query);
    return needle === "" ? options : options.filter((option) => option.search?.includes(needle) === true);
}

// La opción seleccionada se conserva aunque no coincida: un select sin su valor actual perdería la selección.
export function filterZones(options: readonly CatalogOption[], query: string, keep: string): readonly CatalogOption[] {
    const needle = normalize(query);
    return needle === ""
        ? options
        : options.filter((option) => option.value === keep || option.search?.includes(needle) === true);
}

export function browserZoneProposal(input: {
    effective: string;
    browser: string | null;
    catalog: readonly string[];
    dismissed: readonly string[];
}): string | null {
    const { effective, browser, catalog, dismissed } = input;
    if (
        effective !== DEFAULT_TIME_ZONE ||
        browser === null ||
        browser === effective ||
        !catalog.includes(browser) ||
        dismissed.includes(browser)
    ) {
        return null;
    }
    return browser;
}

export function readDismissed(raw: string | null | undefined, userId: string): readonly string[] {
    if (!raw) {
        return [];
    }
    try {
        const value = JSON.parse(raw) as { userId?: unknown; zones?: unknown } | null;
        if (value?.userId === userId && Array.isArray(value.zones)) {
            return value.zones.filter((zone): zone is string => typeof zone === "string");
        }
    } catch {
        return [];
    }
    return [];
}

export function serializeDismissed(userId: string, zones: readonly string[]): string {
    return JSON.stringify({ userId, zones });
}
