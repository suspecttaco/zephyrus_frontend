import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { THEME_COLORS, THEME_KEY } from "./theme.service";

const SCRIPT = readFileSync("public/theme-init.js", "utf8");

function run(storage: () => Storage): { attribute: string | null; color: string } {
    document.documentElement.removeAttribute("data-theme");
    const meta = document.createElement("meta");
    meta.name = "theme-color";
    meta.content = THEME_COLORS.light;
    document.head.append(meta);
    const sandbox = { document };
    Object.defineProperty(sandbox, "localStorage", { get: storage });
    try {
        runInNewContext(SCRIPT, sandbox);
        return { attribute: document.documentElement.getAttribute("data-theme"), color: meta.content };
    } finally {
        meta.remove();
        document.documentElement.removeAttribute("data-theme");
    }
}

function storageWith(value: string | null): () => Storage {
    return () => ({ getItem: (key: string) => (key === THEME_KEY ? value : null) }) as Storage;
}

describe("public/theme-init.js", () => {
    it("con «dark» guardado fija el atributo y el color oscuro", () => {
        expect(run(storageWith("dark"))).toEqual({ attribute: "dark", color: THEME_COLORS.dark });
    });

    it.each([null, "light", "otro"])("con %j no cambia nada (claro)", (value) => {
        expect(run(storageWith(value))).toEqual({ attribute: null, color: THEME_COLORS.light });
    });

    it("con localStorage que lanza no falla y deja el claro", () => {
        const throwing = () => {
            throw new Error("denegado");
        };
        expect(run(throwing)).toEqual({ attribute: null, color: THEME_COLORS.light });
    });

    it("la clave y los colores del script coinciden con los del servicio", () => {
        expect(SCRIPT).toContain(`"${THEME_KEY}"`);
        expect(SCRIPT).toContain(`"${THEME_COLORS.dark}"`);
    });
});
