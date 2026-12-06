import { TestBed } from "@angular/core/testing";
import { applyEach, form, schema, submit, type FieldTree } from "@angular/forms/signals";
import { signal } from "@angular/core";
import { ApiError } from "@app/core/api";
import { bindServerErrors } from "./server-errors";

function apiError(details: { field: string; message: string }[]): ApiError {
    return new ApiError(400, "invalid_request", "x", details);
}

function flat() {
    return TestBed.runInInjectionContext(() => form(signal({ email: "", password: "" })));
}

function nested() {
    interface Item {
        amount: string;
    }
    const itemSchema = schema<Item>(() => undefined);
    return TestBed.runInInjectionContext(() =>
        form(signal({ title: "", items: [{ amount: "" }, { amount: "" }] }), (path) => {
            applyEach(path.items, itemSchema);
        }),
    );
}

describe("bindServerErrors", () => {
    it("asigna cada mensaje traducido al campo plano que coincide", () => {
        const f = flat();
        const result = bindServerErrors(
            apiError([
                { field: "email", message: "Must be a valid email address." },
                { field: "password", message: "Must contain at least one digit." },
                { field: "password", message: "Must be at least 8 bytes long." },
                { field: "password", message: "Must contain at least one digit." },
            ]),
            f,
        );
        expect(result.unbound).toEqual([]);
        expect(result.errors.map((e) => [e.fieldTree === f.email, e.kind, e.message])).toEqual([
            [true, "server", "Escribe un correo electrónico válido."],
            [false, "server", "La contraseña debe incluir al menos un número."],
            [false, "server", "La contraseña debe tener al menos 8 caracteres."],
        ]);
        expect(result.errors[1]?.fieldTree).toBe(f.password);
        expect(result.errors[2]?.fieldTree).toBe(f.password);
    });

    it("resuelve rutas anidadas con punto y con corchetes", () => {
        const f = nested();
        const dotted = bindServerErrors(apiError([{ field: "items.1.amount", message: "Required." }]), f);
        expect(dotted.errors).toHaveLength(1);
        expect(dotted.errors[0]?.fieldTree).toBe(f.items[1].amount);
        const bracket = bindServerErrors(apiError([{ field: "items[0].amount", message: "Required." }]), f);
        expect(bracket.errors[0]?.fieldTree).toBe(f.items[0].amount);
    });

    it("manda a unbound los campos inexistentes, body, claves ajenas y rutas peligrosas", () => {
        const f = nested();
        const result = bindServerErrors(
            apiError([
                { field: "body", message: "Required." },
                { field: "items.9.amount", message: "Required." },
                { field: "extra", message: "Unknown field." },
                { field: "__proto__", message: "Unknown field." },
                { field: "title.nope", message: "Required." },
                { field: "constructor", message: "Required." },
                { field: "name", message: "Required." },
                { field: "call", message: "Required." },
            ]),
            f,
        );
        expect(result.errors).toEqual([]);
        expect(result.unbound.map((u) => u.field)).toEqual([
            "body",
            "items.9.amount",
            "extra",
            "__proto__",
            "title.nope",
            "constructor",
            "name",
            "call",
        ]);
    });

    it("sin ApiError o sin details no hay errores", () => {
        const f = flat();
        expect(bindServerErrors(new Error("x"), f)).toEqual({ errors: [], unbound: [] });
        expect(bindServerErrors(new ApiError(409, "conflict", "x"), f)).toEqual({ errors: [], unbound: [] });
    });

    it("usa el conjunto de mensajes del formulario", () => {
        const f = flat();
        const result = bindServerErrors(apiError([{ field: "email", message: "Required." }]), f, {
            fields: { email: { required: "Escribe tu correo electrónico." } },
        });
        expect(result.errors[0]?.message).toBe("Escribe tu correo electrónico.");
    });

    it("un error server se muestra tras submit y se limpia al editar el campo", async () => {
        const f = flat();
        f.email().value.set("a@b.c");
        f.password().value.set("abc");
        await submit(f, {
            action: () => {
                const bound = bindServerErrors(
                    apiError([
                        { field: "email", message: "Must be a valid email address." },
                        { field: "password", message: "Must contain at least one digit." },
                    ]),
                    f,
                );
                return Promise.resolve(bound.errors);
            },
        });
        expect(
            f
                .email()
                .errors()
                .map((e) => e.kind),
        ).toEqual(["server"]);
        expect(f.password().errors()).toHaveLength(1);
        f.email().value.set("a@b.cc");
        expect(f.email().errors()).toEqual([]);
        expect(f.password().errors()).toHaveLength(1);
    });
});

describe("tipos", () => {
    it("acepta un FieldTree como raíz", () => {
        const f: FieldTree<unknown> = flat();
        expect(bindServerErrors(new Error("x"), f).errors).toEqual([]);
    });
});
