import {
    browserZoneProposal,
    buildZoneOptions,
    cityOf,
    filterZones,
    matchingZones,
    offsetLabel,
    readDismissed,
    regionOf,
    serializeDismissed,
    zoneOption,
} from "./time-zone-model";

const WINTER = new Date("2026-12-18T06:30:00Z");
const SUMMER = new Date("2026-07-15T12:00:00Z");
const MINUS = "\u2212";

const ENTRIES = [
    { code: "America/Argentina/Buenos_Aires", name: "Buenos Aires" },
    { code: "America/Mazatlan", name: "Mazatlan" },
    { code: "America/Mexico_City", name: "Mexico City" },
    { code: "Asia/Kolkata", name: "Kolkata" },
    { code: "Europe/Madrid", name: "Madrid" },
    { code: "UTC", name: "UTC" },
];

describe("regionOf y cityOf", () => {
    it.each([
        ["America/Mazatlan", "América", "Mazatlan"],
        ["America/Argentina/Buenos_Aires", "América", "Buenos Aires (Argentina)"],
        ["America/Indiana/Knox", "América", "Knox (Indiana)"],
        ["America/North_Dakota/New_Salem", "América", "New Salem (North Dakota)"],
        ["Europe/Madrid", "Europa", "Madrid"],
        ["Africa/Addis_Ababa", "África", "Addis Ababa"],
        ["Pacific/Pago_Pago", "Pacífico", "Pago Pago"],
        ["Indian/Maldives", "Índico", "Maldives"],
        ["Antarctica/Troll", "Antártida", "Troll"],
        ["Arctic/Longyearbyen", "Ártico", "Longyearbyen"],
        ["Australia/Sydney", "Australia", "Sydney"],
        ["Atlantic/Reykjavik", "Atlántico", "Reykjavik"],
        ["UTC", "UTC", "UTC"],
        ["Etc/GMT+7", "Otras", "GMT+7"],
    ])("%s → región %s, ciudad %s", (code, region, city) => {
        expect(regionOf(code)).toBe(region);
        expect(cityOf(code)).toBe(city);
    });
});

describe("offsetLabel", () => {
    it.each([
        [-420, `UTC${MINUS}07:00`],
        [330, "UTC+05:30"],
        [0, "UTC"],
        [840, "UTC+14:00"],
        [-690, `UTC${MINUS}11:30`],
    ])("%i minutos → %s", (minutes, label) => {
        expect(offsetLabel(minutes)).toBe(label);
    });
});

describe("zoneOption", () => {
    it("America/Mazatlan en invierno: etiqueta, región y valor", () => {
        expect(zoneOption({ code: "America/Mazatlan", name: "Mazatlan" }, WINTER)).toMatchObject({
            value: "America/Mazatlan",
            label: `Mazatlan · UTC${MINUS}07:00`,
            group: "América",
        });
    });

    it("Asia/Kolkata trae el desfase de media hora y UTC no repite el nombre", () => {
        expect(zoneOption({ code: "Asia/Kolkata", name: "Kolkata" }, WINTER).label).toBe("Kolkata · UTC+05:30");
        expect(zoneOption({ code: "UTC", name: "UTC" }, WINTER)).toMatchObject({ label: "UTC", group: "UTC" });
    });

    it("el desfase de Europe/Madrid cambia con el horario de verano", () => {
        const entry = { code: "Europe/Madrid", name: "Madrid" };
        expect(zoneOption(entry, WINTER).label).toBe("Madrid · UTC+01:00");
        expect(zoneOption(entry, SUMMER).label).toBe("Madrid · UTC+02:00");
    });

    it("un código desconocido para Intl se conserva sin desfase", () => {
        expect(zoneOption({ code: "Marte/Olympus", name: "Olympus" }, WINTER)).toMatchObject({
            value: "Marte/Olympus",
            label: "Olympus",
            group: "Otras",
        });
    });
});

describe("filtro de zonas", () => {
    const options = buildZoneOptions(ENTRIES, WINTER);
    const values = (list: readonly { value: string }[]) => list.map((option) => option.value);

    it("conserva el orden del servidor", () => {
        expect(values(options)).toEqual(ENTRIES.map((entry) => entry.code));
    });

    it.each([
        ["mazat", ["America/Mazatlan"]],
        ["MAZAT", ["America/Mazatlan"]],
        ["ARGENTINA", ["America/Argentina/Buenos_Aires"]],
        ["-07", ["America/Mazatlan"]],
        [`UTC${MINUS}07:00`, ["America/Mazatlan"]],
        ["america/mex", ["America/Mexico_City"]],
        ["+05:30", ["Asia/Kolkata"]],
        ["europa", ["Europe/Madrid"]],
        ["América", ["America/Argentina/Buenos_Aires", "America/Mazatlan", "America/Mexico_City"]],
        ["america", ["America/Argentina/Buenos_Aires", "America/Mazatlan", "America/Mexico_City"]],
    ])("«%s» coincide con %j", (query, expected) => {
        expect(values(matchingZones(options, query))).toEqual(expected);
    });

    it("una consulta vacía o de espacios devuelve todo", () => {
        expect(matchingZones(options, "  ")).toBe(options);
        expect(filterZones(options, "", "UTC")).toBe(options);
    });

    it("sin coincidencias solo queda la opción actual", () => {
        expect(values(matchingZones(options, "zzzz"))).toEqual([]);
        expect(values(filterZones(options, "zzzz", "America/Mexico_City"))).toEqual(["America/Mexico_City"]);
    });

    it("la opción actual se conserva aunque no coincida y no se duplica si coincide", () => {
        expect(values(filterZones(options, "mazat", "UTC"))).toEqual(["America/Mazatlan", "UTC"]);
        expect(values(filterZones(options, "mazat", "America/Mazatlan"))).toEqual(["America/Mazatlan"]);
    });
});

describe("browserZoneProposal", () => {
    const base = {
        effective: "America/Mexico_City",
        browser: "America/Mazatlan",
        catalog: ["America/Mazatlan", "America/Mexico_City"],
        dismissed: [] as string[],
    };

    it("propone la zona del navegador cuando la efectiva es el defecto y el navegador es otra del catálogo", () => {
        expect(browserZoneProposal(base)).toBe("America/Mazatlan");
    });

    it.each([
        ["navegador igual a la efectiva", { browser: "America/Mexico_City" }],
        ["navegador fuera del catálogo", { browser: "Etc/GMT+7" }],
        ["ya descartada", { dismissed: ["America/Mazatlan"] }],
        ["zona efectiva distinta del defecto", { effective: "Asia/Kolkata" }],
        ["sin navegador", { browser: null }],
        ["catálogo vacío", { catalog: [] as string[] }],
    ])("no propone con %s", (_name, patch) => {
        expect(browserZoneProposal({ ...base, ...patch })).toBeNull();
    });

    it("descartar otra zona no impide proponer esta", () => {
        expect(browserZoneProposal({ ...base, dismissed: ["Asia/Kolkata"] })).toBe("America/Mazatlan");
    });
});

describe("readDismissed y serializeDismissed", () => {
    it("ida y vuelta del mismo usuario", () => {
        expect(readDismissed(serializeDismissed("u1", ["America/Mazatlan"]), "u1")).toEqual(["America/Mazatlan"]);
    });

    it.each([
        ["otro usuario", serializeDismissed("u2", ["America/Mazatlan"])],
        ["JSON roto", "{roto"],
        ["null", "null"],
        ["sin zonas", JSON.stringify({ userId: "u1" })],
        ["nada", null],
        ["vacío", ""],
    ])("%s da una lista vacía", (_name, raw) => {
        expect(readDismissed(raw, "u1")).toEqual([]);
    });

    it("descarta entradas que no son texto", () => {
        expect(readDismissed(JSON.stringify({ userId: "u1", zones: ["UTC", 4, null] }), "u1")).toEqual(["UTC"]);
    });
});
