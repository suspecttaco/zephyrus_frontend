import { TestBed } from "@angular/core/testing";
import { THEME_COLORS, THEME_KEY, THEME_STORAGE, ThemeService } from "./theme.service";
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

function dispatchStorage(key: string | null, newValue: string | null): void {
    window.dispatchEvent(new StorageEvent("storage", { key, newValue }));
}

describe("ThemeService", () => {
    beforeEach(() => {
        const element = document.createElement("meta");
        element.name = "theme-color";
        element.content = THEME_COLORS.light;
        document.head.append(element);
        document.documentElement.removeAttribute("data-theme");
    });

    afterEach(() => {
        meta().remove();
        document.documentElement.removeAttribute("data-theme");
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
        expect(meta().content).toBe(THEME_COLORS.dark);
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
        expect(meta().content).toBe("#11131b");
        theme.toggle();
        expect(storage.data.get("zx.theme")).toBe("light");
        expect(document.documentElement.hasAttribute("data-theme")).toBe(false);
        expect(meta().content).toBe("#f7f8fa");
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
