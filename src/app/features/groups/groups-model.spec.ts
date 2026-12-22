import { ANA_ID, group, LUIS_ID, member, REA_ID } from "@app/core/groups/group-fixtures";
import {
    buildCreateBody,
    buildUpdateBody,
    createdLine,
    headerCardModel,
    isPristine,
    memberCountLabel,
    memberRowModel,
    roleBadge,
    toFormValue,
} from "./groups-model";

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
        expect(roleBadge("GROUP_ADMIN")).toEqual({ label: "Administrador", icon: "bolt", tone: "primary" });
        expect(roleBadge("MEMBER").label).toBe("Miembro");
        expect(roleBadge("READER")).toEqual({ label: "Lector", icon: "visibility", tone: "neutral" });
        expect(roleBadge("MEMBER").tone).toBe("neutral");
    });

    it("isPristine detecta el formulario sin tocar", () => {
        expect(isPristine({ name: "", description: "" })).toBe(true);
        expect(isPristine({ name: "x", description: "" })).toBe(false);
    });
});

describe("createdLine", () => {
    it("con el conteo del grupo lo añade tras un punto medio y sin él deja solo la fecha", () => {
        expect(createdLine("19 dic 2026", 4)).toBe("Creado el 19 dic 2026 · 4 miembros");
        expect(createdLine("19 dic 2026", 1)).toBe("Creado el 19 dic 2026 · 1 miembro");
        expect(createdLine("19 dic 2026", null)).toBe("Creado el 19 dic 2026");
    });
});

describe("headerCardModel", () => {
    it("deriva conteo, «Activo» y la insignia de rol propio", () => {
        expect(headerCardModel({ memberCount: 3, isActive: true, myRole: "GROUP_ADMIN" })).toEqual({
            countLabel: "3 miembros",
            showActive: true,
            role: { label: "Administrador", icon: "bolt", tone: "primary" },
        });
    });

    it("sin miembros cargados no hay conteo y sin rol propio no hay insignia", () => {
        expect(headerCardModel({ memberCount: null, isActive: false, myRole: null })).toEqual({
            countLabel: null,
            showActive: false,
            role: null,
        });
    });
});

describe("memberRowModel", () => {
    const trio = [member(ANA_ID, "GROUP_ADMIN"), member(LUIS_ID, "MEMBER"), member(REA_ID, "READER")];
    const row = (userId: string, patch: Partial<Parameters<typeof memberRowModel>[0]> = {}) =>
        memberRowModel({
            member: trio.find((item) => item.userId === userId) ?? member(userId, "MEMBER"),
            members: trio,
            known: false,
            isSelf: false,
            canManage: true,
            ...patch,
        });

    it("sin nombre conocido el título va en monoespaciada y con nombre no", () => {
        expect(row(LUIS_ID).mono).toBe(true);
        expect(row(ANA_ID, { known: true }).mono).toBe(false);
    });

    it("«Tú» solo en la fila propia", () => {
        expect(row(ANA_ID, { isSelf: true, known: true }).showYou).toBe(true);
        expect(row(LUIS_ID).showYou).toBe(false);
    });

    it("el único administrador lleva la nota y no se quita, aunque quien gestiona no sea él", () => {
        expect(row(ANA_ID, { isSelf: true }).soleAdmin).toBe(true);
        expect(row(ANA_ID, { isSelf: false }).canRemove).toBe(false);
        expect(row(LUIS_ID).soleAdmin).toBe(false);
    });

    it("«Quitar» exige gestionar y no ser la fila propia; un lector no gestiona", () => {
        expect(row(LUIS_ID).canRemove).toBe(true);
        expect(row(LUIS_ID, { isSelf: true }).canRemove).toBe(false);
        expect(row(LUIS_ID, { canManage: false }).canRemove).toBe(false);
    });

    it("con dos administradores ninguno es el único", () => {
        const ana = member(ANA_ID, "GROUP_ADMIN");
        const two = [ana, member(LUIS_ID, "GROUP_ADMIN")];
        expect(
            memberRowModel({ member: ana, members: two, known: true, isSelf: true, canManage: true }).soleAdmin,
        ).toBe(false);
    });

    it("la insignia sigue al rol del miembro", () => {
        expect(row(REA_ID).role.label).toBe("Lector");
    });
});
