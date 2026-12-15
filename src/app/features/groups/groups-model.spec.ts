import { group } from "@app/core/groups/group-fixtures";
import { buildCreateBody, buildUpdateBody, isPristine, memberCountLabel, roleBadge, toFormValue } from "./groups-model";

describe("buildCreateBody", () => {
    it("recorta el nombre y omite la descripción vacía", () => {
        expect(buildCreateBody({ name: "  Familia Gómez ", description: "   " })).toEqual({ name: "Familia Gómez" });
    });

    it("envía la descripción cuando tiene texto", () => {
        expect(buildCreateBody({ name: "Casa", description: " Gastos " })).toEqual({
            name: "Casa",
            description: "Gastos",
        });
    });
});

describe("buildUpdateBody", () => {
    const original = group({ name: "Casa", description: "Gastos" });

    it("sin diferencias devuelve null", () => {
        expect(buildUpdateBody(original, toFormValue(original))).toBeNull();
        expect(buildUpdateBody(original, { name: " Casa ", description: "Gastos " })).toBeNull();
    });

    it("solo el nombre, solo la descripción y ambos", () => {
        expect(buildUpdateBody(original, { name: "Hogar", description: "Gastos" })).toEqual({ name: "Hogar" });
        expect(buildUpdateBody(original, { name: "Casa", description: "Otra" })).toEqual({ description: "Otra" });
        expect(buildUpdateBody(original, { name: "Hogar", description: "Otra" })).toEqual({
            name: "Hogar",
            description: "Otra",
        });
    });

    it("una descripción borrada se envía como null y una ya vacía no cuenta como cambio", () => {
        expect(buildUpdateBody(original, { name: "Casa", description: "  " })).toEqual({ description: null });
        const bare = group({ description: null });
        expect(buildUpdateBody(bare, toFormValue(bare))).toBeNull();
    });
});

describe("ayudas de vista", () => {
    it("memberCountLabel distingue singular y plural", () => {
        expect(memberCountLabel(1)).toBe("1 miembro");
        expect(memberCountLabel(2)).toBe("2 miembros");
    });

    it("roleBadge da texto, icono y tono por rol", () => {
        expect(roleBadge("GROUP_ADMIN")).toEqual({ label: "Administrador", icon: "bolt", tone: "info" });
        expect(roleBadge("MEMBER").label).toBe("Miembro");
        expect(roleBadge("READER")).toEqual({ label: "Lector", icon: "visibility", tone: "neutral" });
    });

    it("isPristine detecta el formulario sin tocar", () => {
        expect(isPristine({ name: "", description: "" })).toBe(true);
        expect(isPristine({ name: "x", description: "" })).toBe(false);
    });
});
