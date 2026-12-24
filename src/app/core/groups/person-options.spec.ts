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
