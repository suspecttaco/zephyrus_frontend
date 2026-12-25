import { withEmailOnDuplicates } from "./person-options";

const options = [
    { value: "a", label: "Ana" },
    { value: "b", label: "Ana" },
    { value: "c", label: "Luis" },
];

describe("withEmailOnDuplicates", () => {
    it("añade el correo solo a las opciones homónimas", () => {
        const labels = withEmailOnDuplicates(options, (id) => `${id}@example.com`).map((option) => option.label);
        expect(labels).toEqual(["Ana (a@example.com)", "Ana (b@example.com)", "Luis"]);
    });

    it("sin correo conocido deja la etiqueta tal cual", () => {
        expect(withEmailOnDuplicates(options, () => null)).toEqual(options);
    });
});

describe("withEmailOnDuplicates: cuentas eliminadas", () => {
    const erased = [
        { value: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaa1b2", label: "Usuario eliminado" },
        { value: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbC3D4", label: "Usuario eliminado" },
        { value: "c", label: "Luis" },
    ];

    it("dos «Usuario eliminado» se distinguen con el sufijo del identificador", () => {
        expect(withEmailOnDuplicates(erased, () => null).map((option) => option.label)).toEqual([
            "Usuario eliminado ·a1b2",
            "Usuario eliminado ·c3d4",
            "Luis",
        ]);
    });

    it("uno solo se queda sin sufijo", () => {
        expect(withEmailOnDuplicates(erased.slice(1), () => null)[0]?.label).toBe("Usuario eliminado");
    });

    it("quien se llama igual pero conserva su correo se distingue por él", () => {
        const emailOf = (id: string) => (id === erased[0]?.value ? "real@example.com" : null);
        expect(withEmailOnDuplicates(erased.slice(0, 2), emailOf).map((option) => option.label)).toEqual([
            "Usuario eliminado (real@example.com)",
            "Usuario eliminado ·c3d4",
        ]);
    });
});
