import { DestroyRef, DOCUMENT, Injectable, InjectionToken, computed, inject, signal } from "@angular/core";

export type Theme = "light" | "dark";

export const THEME_KEY = "zx.theme";

export const THEME_COLORS: Record<Theme, string> = { light: "#F8F6F1", dark: "#121412" };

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

@Injectable({ providedIn: "root" })
export class ThemeService {
    private readonly document = inject(DOCUMENT);
    private readonly storage = inject(THEME_STORAGE);
    private readonly state = signal<Theme>("light");

    readonly theme = this.state.asReadonly();
    readonly isDark = computed(() => this.state() === "dark");

    constructor() {
        this.apply(parseTheme(this.read()) ?? "light");
        const view = this.document.defaultView;
        if (view) {
            const onStorage = (event: StorageEvent) => {
                const next = event.key === THEME_KEY ? parseTheme(event.newValue) : null;
                if (next) {
                    this.apply(next);
                }
            };
            view.addEventListener("storage", onStorage);
            inject(DestroyRef).onDestroy(() => {
                view.removeEventListener("storage", onStorage);
            });
        }
    }

    set(theme: Theme): void {
        try {
            this.storage?.setItem(THEME_KEY, theme);
        } catch {
            // Sin almacenamiento (modo privado, cuota): el tema vale solo durante la sesión.
        }
        this.apply(theme);
    }

    toggle(): void {
        this.set(this.isDark() ? "light" : "dark");
    }

    private read(): string | null {
        try {
            return this.storage?.getItem(THEME_KEY) ?? null;
        } catch {
            return null;
        }
    }

    private apply(theme: Theme): void {
        this.state.set(theme);
        const root = this.document.documentElement;
        // Reescribir el mismo valor también dispara los observadores de mutaciones: se evita para no parpadear.
        if (theme === "dark") {
            if (root.getAttribute("data-theme") !== "dark") {
                root.setAttribute("data-theme", "dark");
            }
        } else {
            root.removeAttribute("data-theme");
        }
        this.document.querySelector('meta[name="theme-color"]')?.setAttribute("content", THEME_COLORS[theme]);
    }
}
