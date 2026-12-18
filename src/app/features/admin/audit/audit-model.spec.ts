import { actorLabel, diffFields, formatFieldValue, groupLabel, outcomeTone, shortId, stampOf } from "./audit-model";
import { AUDIT_OUTCOME_LABELS } from "./audit-texts";

const ctx = { now: new Date("2026-12-16T18:00:00Z"), timeZone: "America/Mexico_City" };
const ID = "11111111-1111-4111-8111-111111111103";

describe("actorLabel", () => {
    it("«Sin identificar» cuando no hay actor y el nombre cuando lo hay", () => {
        expect(actorLabel(null, () => "x")).toBe("Sin identificar");
        expect(actorLabel(ID, () => "Luis")).toBe("Luis");
    });
});

describe("outcomeTone", () => {
    it.each([
        ["success", "success"],
        ["failure", "error"],
        ["denied", "warning"],
        ["throttled", "warning"],
        ["suppressed", "neutral"],
    ] as const)("%s tiene tono %s, un icono y su texto", (outcome, tone) => {
        const result = outcomeTone(outcome);
        expect(result.tone).toBe(tone);
        expect(result.icon).not.toBe("");
        expect(result.label).toBe(AUDIT_OUTCOME_LABELS[outcome]);
    });

    it("un resultado nuevo se muestra tal cual", () => {
        expect(outcomeTone("quizas")).toMatchObject({ tone: "neutral", label: "«quizas»" });
    });
});

describe("groupLabel", () => {
    it("usa el nombre del hogar conocido o «Otro hogar ·xxxx»", () => {
        expect(groupLabel(null, [])).toBeNull();
        expect(groupLabel(ID, [{ id: ID, name: "Familia" }])).toBe("Familia");
        expect(groupLabel(ID, [])).toBe("Otro hogar ·1103");
        expect(groupLabel(ID, null)).toBe("Otro hogar ·1103");
        expect(shortId(ID)).toBe("1103");
    });
});

describe("diffFields", () => {
    it("marca el campo que cambió y deja igual el resto", () => {
        expect(diffFields({ id: ID, role: "MEMBER" }, { id: ID, role: "HOUSEHOLD_ADMIN" })).toEqual([
            { key: "id", before: ID, after: ID, changed: false },
            { key: "role", before: "MEMBER", after: "HOUSEHOLD_ADMIN", changed: true },
        ]);
    });

    it("sin estado previo todo es alta y sin posterior todo es baja", () => {
        expect(diffFields(null, { name: "Despensa" })).toEqual([
            { key: "name", before: undefined, after: "Despensa", changed: true },
        ]);
        expect(diffFields({ name: "Despensa" }, null)).toEqual([
            { key: "name", before: "Despensa", after: undefined, changed: true },
        ]);
        expect(diffFields(null, null)).toEqual([]);
    });

    it("une las claves de ambos lados en orden de aparición y detecta altas y bajas de campo", () => {
        const fields = diffFields({ a: 1, b: 2 }, { b: 2, c: 3 });
        expect(fields.map((field) => [field.key, field.changed])).toEqual([
            ["a", true],
            ["b", false],
            ["c", true],
        ]);
    });

    it("compara los objetos anidados por contenido y trata null como un valor", () => {
        expect(diffFields({ o: { x: 1 }, n: null }, { o: { x: 1 }, n: null }).map((f) => f.changed)).toEqual([
            false,
            false,
        ]);
        expect(diffFields({ o: { x: 1 } }, { o: { x: 2 } })[0]?.changed).toBe(true);
        expect(diffFields({ n: null }, { n: "a" })[0]?.changed).toBe(true);
    });
});

describe("formatFieldValue", () => {
    it("los campos *InCents son dinero y los demás números no", () => {
        expect(formatFieldValue("priceInCents", 4550, ctx)).toEqual({ kind: "text", text: "$45.50" });
        expect(formatFieldValue("quantity", 4550, ctx)).toEqual({ kind: "text", text: "4550" });
        expect(formatFieldValue("priceInCents", 45.5, ctx)).toEqual({ kind: "text", text: "45.5" });
    });

    it("las fechas ISO con hora se muestran en la zona del hogar", () => {
        expect(formatFieldValue("createdAt", "2026-12-14T18:30:00.000Z", ctx)).toEqual({
            kind: "text",
            text: "14 dic 2026 · 12:30",
        });
    });

    it("un identificador se acorta y conserva el completo", () => {
        expect(formatFieldValue("id", ID, ctx)).toEqual({ kind: "id", short: "1103", full: ID });
    });

    it("null, booleanos y texto", () => {
        expect(formatFieldValue("x", null, ctx)).toEqual({ kind: "text", text: "—" });
        expect(formatFieldValue("x", undefined, ctx)).toEqual({ kind: "text", text: "—" });
        expect(formatFieldValue("x", true, ctx)).toEqual({ kind: "text", text: "Sí" });
        expect(formatFieldValue("x", false, ctx)).toEqual({ kind: "text", text: "No" });
        expect(formatFieldValue("name", "<b>Despensa</b>", ctx)).toEqual({ kind: "text", text: "<b>Despensa</b>" });
    });

    it("un objeto anidado va como JSON y se trunca a 120 caracteres con el completo disponible", () => {
        expect(formatFieldValue("o", { a: 1 }, ctx)).toEqual({
            kind: "json",
            text: '{"a":1}',
            full: '{"a":1}',
            truncated: false,
        });
        const long = formatFieldValue("o", { text: "x".repeat(200) }, ctx);
        expect(long).toMatchObject({ kind: "json", truncated: true });
        if (long.kind === "json") {
            expect(long.text).toHaveLength(121);
            expect(long.text.endsWith("…")).toBe(true);
            expect(long.full.length).toBeGreaterThan(200);
        }
    });
});

describe("stampOf", () => {
    it("fecha y hora de la zona", () => {
        expect(stampOf("2026-12-15T20:00:00.000Z", ctx.now, ctx.timeZone)).toBe("15 dic 2026 · 14:00");
    });
});
