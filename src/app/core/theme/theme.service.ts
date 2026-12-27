import { DestroyRef, DOCUMENT, Injectable, InjectionToken, computed, inject, signal } from "@angular/core";

export type Theme = "light" | "dark";

export const PALETTES = ["bosque", "marino", "arcilla", "ciruela"] as const;
export type Palette = (typeof PALETTES)[number];

export interface ThemeChange {
    theme?: Theme;
    palette?: Palette;
}

export const THEME_KEY = "zx.theme";
export const PALETTE_KEY = "zx.palette";

// [claro, oscuro]
export const THEME_COLORS: Record<Palette, readonly [string, string]> = {
    bosque: ["#F8F6F1", "#121412"],
    marino: ["#F8F9FF", "#031427"],
    arcilla: ["#FFF8F5", "#17130F"],
    ciruela: ["#FBF8FF", "#121319"],
};

export const FADE_CLASS = "zx-theme-fade";
// El mismo valor que --zx-duration-slow: la clase sobra en cuanto termina la transición.
export const FADE_MS = 280;

function safeLocalStorage(): Storage | null {
    try {
        return "localStorage" in globalThis ? globalThis.localStorage : null;
    } catch {
        return null;
    }
}

export const THEME_STORAGE = new InjectionToken<Storage | null>("THEME_STORAGE", { factory: safeLocalStorage });

function parseTheme(value: string | null | undefined): Theme | null {
    return value === "light" || value === "dark" ? value : null;
}

function parsePalette(value: string | null | undefined): Palette | null {
    return value && Object.hasOwn(THEME_COLORS, value) ? (value as Palette) : null;
}

@Injectable({ providedIn: "root" })
export class ThemeService {
    private readonly document = inject(DOCUMENT);
    private readonly storage = inject(THEME_STORAGE);
    private readonly mode = signal<Theme>("light");
    private readonly colors = signal<Palette>("bosque");
    private timer: ReturnType<typeof setTimeout> | undefined;

    readonly theme = this.mode.asReadonly();
    readonly palette = this.colors.asReadonly();
    readonly isDark = computed(() => this.mode() === "dark");

    constructor() {
        this.mode.set(parseTheme(this.read(THEME_KEY)) ?? "light");
        this.colors.set(parsePalette(this.read(PALETTE_KEY)) ?? "bosque");
        this.paint();
        const view = this.document.defaultView;
        if (view) {
            const onStorage = ({ key, newValue }: StorageEvent) => {
                const theme = key === THEME_KEY ? parseTheme(newValue) : null;
                const palette = key === PALETTE_KEY ? parsePalette(newValue) : null;
                // Sin reescribir el almacenamiento: dos pestañas se pisarían valores ya superados.
                this.apply({ theme: theme ?? this.mode(), palette: palette ?? this.colors() }, true, false);
            };
            view.addEventListener("storage", onStorage);
            inject(DestroyRef).onDestroy(() => {
                view.removeEventListener("storage", onStorage);
                clearTimeout(this.timer);
            });
        }
    }

    set(theme: Theme, animate = true): void {
        this.apply({ theme }, animate);
    }

    setPalette(palette: Palette, animate = true): void {
        this.apply({ palette }, animate);
    }

    // Tema y paleta a la vez comparten un solo fundido.
    apply({ theme, palette }: ThemeChange, animate = true, persist = true): void {
        if (persist) {
            this.write(THEME_KEY, theme);
            this.write(PALETTE_KEY, palette);
        }
        theme ??= this.mode();
        palette ??= this.colors();
        if (theme === this.mode() && palette === this.colors()) {
            return;
        }
        this.mode.set(theme);
        this.colors.set(palette);
        const still =
            !animate ||
            this.document.hidden ||
            (typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches);
        if (!still) {
            const root = this.document.documentElement;
            root.classList.add(FADE_CLASS);
            clearTimeout(this.timer);
            this.timer = setTimeout(() => {
                root.classList.remove(FADE_CLASS);
            }, FADE_MS);
        }
        this.paint();
    }

    toggle(): void {
        this.set(this.isDark() ? "light" : "dark");
    }

    private read(key: string): string | null {
        try {
            return this.storage?.getItem(key) ?? null;
        } catch {
            return null;
        }
    }

    private write(key: string, value: string | undefined): void {
        try {
            if (value) {
                this.storage?.setItem(key, value);
            }
        } catch {
            // Sin almacenamiento (modo privado, cuota): la elección vale solo durante la sesión.
        }
    }

    private paint(): void {
        const dark = this.isDark();
        const palette = this.colors();
        const root = this.document.documentElement;
        if (dark) {
            root.setAttribute("data-theme", "dark");
        } else {
            root.removeAttribute("data-theme");
        }
        if (palette === "bosque") {
            root.removeAttribute("data-palette");
        } else {
            root.setAttribute("data-palette", palette);
        }
        this.document
            .querySelector('meta[name="theme-color"]')
            ?.setAttribute("content", THEME_COLORS[palette][dark ? 1 : 0]);
    }
}
