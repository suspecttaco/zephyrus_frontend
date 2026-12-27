import { TestBed } from "@angular/core/testing";
import {
    FADE_CLASS,
    FADE_MS,
    PALETTE_KEY,
    THEME_COLORS,
    THEME_KEY,
    THEME_STORAGE,
    ThemeService,
} from "./theme.service";
import { query } from "@app/testing/dom";

class FakeStorage implements Pick<Storage, "getItem" | "setItem"> {
    readonly data = new Map<string, string>();
    getItem(key: string): string | null {
        return this.data.get(key) ?? null;
    }
    setItem(key: string, value: string): void {
        this.data.set(key, value);
    }
}

const THROWING = {
    getItem() {
        throw new Error("denegado");
    },
    setItem() {
        throw new Error("cuota");
    },
} as unknown as Storage;

function setup(storage: Storage | null) {
    TestBed.configureTestingModule({ providers: [{ provide: THEME_STORAGE, useValue: storage }] });
    return TestBed.inject(ThemeService);
}

function meta(): HTMLMetaElement {
    return query(document, 'meta[name="theme-color"]') as HTMLMetaElement;
}

function reset(): void {
    const root = document.documentElement;
    root.removeAttribute("data-theme");
    root.removeAttribute("data-palette");
    root.classList.remove(FADE_CLASS);
}

const root = () => document.documentElement;

function reducedMotion(matches: boolean): void {
    vi.stubGlobal("matchMedia", (query: string) => ({ matches: matches && query.includes("reduced-motion") }));
}

function dispatchStorage(key: string | null, newValue: string | null): void {
    window.dispatchEvent(new StorageEvent("storage", { key, newValue }));
}

describe("ThemeService", () => {
    beforeEach(() => {
        const element = document.createElement("meta");
        element.name = "theme-color";
        element.content = THEME_COLORS.bosque[0];
        document.head.append(element);
        reset();
    });

    afterEach(() => {
        meta().remove();
        reset();
    });

    it("sin clave guardada abre en claro y sin atributo", () => {
        const theme = setup(new FakeStorage() as unknown as Storage);
        expect(theme.theme()).toBe("light");
        expect(theme.isDark()).toBe(false);
        expect(document.documentElement.hasAttribute("data-theme")).toBe(false);
    });

    it("con «dark» guardado aplica el atributo y el color de la barra", () => {
        const storage = new FakeStorage();
        storage.setItem(THEME_KEY, "dark");
        const theme = setup(storage as unknown as Storage);
        expect(theme.isDark()).toBe(true);
        expect(document.documentElement.getAttribute("data-theme")).toBe("dark");
        expect(meta().content).toBe(THEME_COLORS.bosque[1]);
    });

    it.each(["blue", "", "DARK", "null"])("el valor guardado %j se trata como sin preferencia", (value) => {
        const storage = new FakeStorage();
        storage.setItem(THEME_KEY, value);
        const theme = setup(storage as unknown as Storage);
        expect(theme.theme()).toBe("light");
        expect(document.documentElement.hasAttribute("data-theme")).toBe(false);
    });

    it("set y toggle escriben zx.theme, el atributo y theme-color; claro quita el atributo", () => {
        const storage = new FakeStorage();
        const theme = setup(storage as unknown as Storage);
        theme.set("dark");
        expect(storage.data.get("zx.theme")).toBe("dark");
        expect(document.documentElement.getAttribute("data-theme")).toBe("dark");
        expect(meta().content).toBe("#121412");
        theme.toggle();
        expect(storage.data.get("zx.theme")).toBe("light");
        expect(document.documentElement.hasAttribute("data-theme")).toBe(false);
        expect(meta().content).toBe("#F8F6F1");
        theme.toggle();
        expect(theme.theme()).toBe("dark");
    });

    it("con almacenamiento que lanza cambia en memoria sin error", () => {
        const theme = setup(THROWING);
        expect(theme.theme()).toBe("light");
        expect(() => {
            theme.set("dark");
        }).not.toThrow();
        expect(theme.isDark()).toBe(true);
        expect(document.documentElement.getAttribute("data-theme")).toBe("dark");
    });

    it("sin almacenamiento disponible también funciona durante la sesión", () => {
        const theme = setup(null);
        theme.set("dark");
        expect(theme.isDark()).toBe(true);
    });

    it("el evento storage de zx.theme aplica el tema; otra clave o un valor inválido se ignoran", () => {
        const theme = setup(new FakeStorage() as unknown as Storage);
        dispatchStorage("zx.theme", "dark");
        expect(theme.theme()).toBe("dark");
        expect(document.documentElement.getAttribute("data-theme")).toBe("dark");
        dispatchStorage("otra", "light");
        expect(theme.theme()).toBe("dark");
        dispatchStorage("zx.theme", "rojo");
        expect(theme.theme()).toBe("dark");
        dispatchStorage("zx.theme", null);
        expect(theme.theme()).toBe("dark");
        dispatchStorage("zx.theme", "light");
        expect(theme.theme()).toBe("light");
    });

    it("la escucha de storage se retira al destruir el servicio", () => {
        const theme = setup(new FakeStorage() as unknown as Storage);
        TestBed.resetTestingModule();
        dispatchStorage("zx.theme", "dark");
        expect(theme.theme()).toBe("light");
    });
});

describe("ThemeService: paleta", () => {
    beforeEach(() => {
        const element = document.createElement("meta");
        element.name = "theme-color";
        document.head.append(element);
        reset();
    });

    afterEach(() => {
        meta().remove();
        reset();
        vi.useRealTimers();
    });

    it("sin clave guardada usa la base, sin atributo", () => {
        const theme = setup(new FakeStorage() as unknown as Storage);
        expect(theme.palette()).toBe("bosque");
        expect(root().hasAttribute("data-palette")).toBe(false);
        expect(meta().content).toBe("#F8F6F1");
    });

    it("con una paleta guardada y oscuro aplica atributos y theme-color al construirse", () => {
        const storage = new FakeStorage();
        storage.setItem(PALETTE_KEY, "arcilla");
        storage.setItem(THEME_KEY, "dark");
        const theme = setup(storage as unknown as Storage);
        expect(theme.palette()).toBe("arcilla");
        expect(root().getAttribute("data-palette")).toBe("arcilla");
        expect(meta().content).toBe(THEME_COLORS.arcilla[1]);
    });

    it.each(["MARINO", "bbva", ""])("el valor guardado %j cae en la base", (value) => {
        const storage = new FakeStorage();
        storage.setItem(PALETTE_KEY, value);
        expect(setup(storage as unknown as Storage).palette()).toBe("bosque");
        expect(root().hasAttribute("data-palette")).toBe(false);
    });

    it("setPalette guarda zx.palette, no toca el modo y volver a la base quita el atributo", () => {
        const storage = new FakeStorage();
        const theme = setup(storage as unknown as Storage);
        theme.setPalette("marino");
        expect(storage.data.get("zx.palette")).toBe("marino");
        expect(storage.data.has(THEME_KEY)).toBe(false);
        expect(root().getAttribute("data-palette")).toBe("marino");
        expect(root().hasAttribute("data-theme")).toBe(false);
        expect(meta().content).toBe("#F8F9FF");
        theme.set("dark");
        expect(meta().content).toBe("#031427");
        theme.setPalette("bosque");
        expect(root().hasAttribute("data-palette")).toBe(false);
        expect(meta().content).toBe("#121412");
    });

    it("el evento storage de zx.palette aplica la paleta; un valor inválido se ignora", () => {
        const theme = setup(new FakeStorage() as unknown as Storage);
        dispatchStorage("zx.palette", "ciruela");
        expect(theme.palette()).toBe("ciruela");
        expect(root().getAttribute("data-palette")).toBe("ciruela");
        dispatchStorage("zx.palette", "verde");
        dispatchStorage("zx.palette", null);
        expect(theme.palette()).toBe("ciruela");
    });

    it("con almacenamiento que lanza la paleta vale durante la sesión", () => {
        const theme = setup(THROWING);
        theme.setPalette("arcilla");
        expect(root().getAttribute("data-palette")).toBe("arcilla");
    });
});

describe("ThemeService: fundido", () => {
    const faded = () => root().classList.contains(FADE_CLASS);

    beforeEach(() => {
        reset();
        vi.useFakeTimers();
    });

    afterEach(() => {
        reset();
        vi.unstubAllGlobals();
        vi.restoreAllMocks();
        vi.useRealTimers();
    });

    it("pone la clase, cambia los atributos al momento y la quita al terminar, reiniciando con cada cambio", () => {
        reducedMotion(false);
        const theme = setup(new FakeStorage() as unknown as Storage);
        theme.set("dark");
        expect(root().getAttribute("data-theme")).toBe("dark");
        expect(faded()).toBe(true);
        vi.advanceTimersByTime(FADE_MS - 1);
        theme.setPalette("marino");
        expect(root().getAttribute("data-palette")).toBe("marino");
        vi.advanceTimersByTime(FADE_MS - 1);
        expect(faded()).toBe(true);
        vi.advanceTimersByTime(1);
        expect(faded()).toBe(false);
    });

    it("no anima la construcción, un cambio sin efecto ni animate=false", () => {
        const storage = new FakeStorage();
        storage.setItem(THEME_KEY, "dark");
        storage.setItem(PALETTE_KEY, "marino");
        const theme = setup(storage as unknown as Storage);
        theme.set("dark");
        theme.setPalette("marino");
        theme.set("light", false);
        expect(root().hasAttribute("data-theme")).toBe(false);
        expect(faded()).toBe(false);
    });

    it("tema y paleta a la vez se aplican y se guardan en un solo cambio", () => {
        const storage = new FakeStorage();
        const theme = setup(storage as unknown as Storage);
        theme.apply({ theme: "dark", palette: "ciruela" });
        expect(faded()).toBe(true);
        expect(root().getAttribute("data-theme")).toBe("dark");
        expect(root().getAttribute("data-palette")).toBe("ciruela");
        expect([storage.data.get(THEME_KEY), storage.data.get(PALETTE_KEY)]).toEqual(["dark", "ciruela"]);
    });

    it("cambios seguidos terminan en el último", () => {
        const theme = setup(new FakeStorage() as unknown as Storage);
        theme.setPalette("marino");
        theme.setPalette("arcilla");
        theme.setPalette("ciruela");
        expect(root().getAttribute("data-palette")).toBe("ciruela");
    });

    it("otra pestaña también funde", () => {
        setup(new FakeStorage() as unknown as Storage);
        dispatchStorage(THEME_KEY, "dark");
        expect(root().getAttribute("data-theme")).toBe("dark");
        expect(faded()).toBe(true);
    });

    it("con movimiento reducido aplica sin clase", () => {
        reducedMotion(true);
        const theme = setup(new FakeStorage() as unknown as Storage);
        theme.set("dark");
        expect(root().getAttribute("data-theme")).toBe("dark");
        expect(faded()).toBe(false);
    });

    it("con el documento oculto aplica sin clase", () => {
        vi.spyOn(document, "hidden", "get").mockReturnValue(true);
        const theme = setup(new FakeStorage() as unknown as Storage);
        theme.set("dark");
        expect(root().getAttribute("data-theme")).toBe("dark");
        expect(faded()).toBe(false);
    });
});
