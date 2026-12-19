import { Injectable, inject, signal } from "@angular/core";
import { firstValueFrom } from "rxjs";
import { PreferencesApi } from "./preferences-api";
import { buildZoneOptions } from "./time-zone-model";
import { NOW } from "@app/shared/format/clock";

export type CatalogStatus = "idle" | "loading" | "ready" | "error";

export interface CatalogOption {
    value: string;
    label: string;
    // Solo las zonas horarias: rótulo de región y texto normalizado para la búsqueda.
    group?: string;
    search?: string;
}

export interface CatalogState {
    status: CatalogStatus;
    items: readonly CatalogOption[];
}

export type CatalogKind = "currencies" | "locales" | "timeZones";

const ALL_KINDS: readonly CatalogKind[] = ["currencies", "locales", "timeZones"];

const EMPTY: CatalogState = { status: "idle", items: [] };

const DISPLAY_LOCALE = "es-MX";

function displayName(type: "currency" | "language", code: string): string | null {
    try {
        const name = new Intl.DisplayNames(DISPLAY_LOCALE, { type }).of(code);
        return name === undefined || name === code ? null : name;
    } catch {
        return null;
    }
}

export function currencyLabel(code: string, fallback: string): string {
    return `${code} · ${displayName("currency", code) ?? fallback}`;
}

export function localeLabel(code: string, fallback: string): string {
    return displayName("language", code) ?? fallback;
}

export function withCurrentOption(
    options: readonly CatalogOption[],
    current: string,
    unavailable: (code: string) => string,
): readonly CatalogOption[] {
    return options.some((option) => option.value === current)
        ? options
        : [{ value: current, label: unavailable(current) }, ...options];
}

@Injectable({ providedIn: "root" })
export class PreferenceCatalogs {
    private readonly api = inject(PreferencesApi);
    private readonly currenciesState = signal<CatalogState>(EMPTY);
    private readonly localesState = signal<CatalogState>(EMPTY);
    private readonly timeZonesState = signal<CatalogState>(EMPTY);
    private readonly now = inject(NOW);
    private epoch = 0;

    readonly currencies = this.currenciesState.asReadonly();
    readonly locales = this.localesState.asReadonly();
    readonly timeZones = this.timeZonesState.asReadonly();

    ensure(kinds: readonly CatalogKind[] = ALL_KINDS): void {
        for (const kind of kinds) {
            this.ensureOne(kind);
        }
    }

    retry(kind: CatalogKind): void {
        this.ensureOne(kind);
    }

    clear(): void {
        this.epoch++;
        this.currenciesState.set(EMPTY);
        this.localesState.set(EMPTY);
        this.timeZonesState.set(EMPTY);
    }

    private ensureOne(kind: CatalogKind): void {
        const state = this.stateOf(kind);
        if (state().status === "loading" || state().status === "ready") {
            return;
        }
        const epoch = this.epoch;
        state.set({ status: "loading", items: [] });
        void this.fetch(kind).then(
            (items) => {
                if (epoch === this.epoch) {
                    state.set({ status: "ready", items });
                }
            },
            () => {
                if (epoch === this.epoch) {
                    state.set({ status: "error", items: [] });
                }
            },
        );
    }

    private stateOf(kind: CatalogKind) {
        return kind === "currencies"
            ? this.currenciesState
            : kind === "locales"
              ? this.localesState
              : this.timeZonesState;
    }

    private async fetch(kind: CatalogKind): Promise<readonly CatalogOption[]> {
        if (kind === "currencies") {
            const { data } = await firstValueFrom(this.api.currencies());
            // El formato asume centavos: una moneda de otra escala no se ofrece.
            return data
                .filter((currency) => (currency.minorUnits as number) === 2)
                .map((currency) => ({ value: currency.code, label: currencyLabel(currency.code, currency.name) }));
        }
        if (kind === "timeZones") {
            const { data } = await firstValueFrom(this.api.timeZones());
            return buildZoneOptions(data, this.now());
        }
        const { data } = await firstValueFrom(this.api.locales());
        return data.map((locale) => ({ value: locale.code, label: localeLabel(locale.code, locale.name) }));
    }
}
