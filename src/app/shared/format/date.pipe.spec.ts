import { TestBed } from "@angular/core/testing";
import { NOW, TIME_ZONE } from "./clock";
import { DatePipe } from "./date.pipe";

function setup(zone: string | undefined = "America/Mexico_City") {
    TestBed.configureTestingModule({
        providers: [
            DatePipe,
            { provide: NOW, useValue: () => new Date("2026-12-05T18:00:00Z") },
            { provide: TIME_ZONE, useValue: zone },
        ],
    });
    return TestBed.inject(DatePipe);
}

describe("DatePipe", () => {
    it.each([null, undefined])("%s muestra —", (value) => {
        expect(setup().transform(value)).toBe("—");
    });

    it("usa NOW y TIME_ZONE inyectados", () => {
        const pipe = setup();
        expect(pipe.transform("2026-12-05")).toBe("Hoy");
        expect(pipe.transform("2026-12-03T05:30:00Z")).toBe("2 dic");
        TestBed.resetTestingModule();
        expect(setup("UTC").transform("2026-12-03T05:30:00Z")).toBe("3 dic");
    });

    it("acepta estilo", () => {
        const pipe = setup();
        expect(pipe.transform("2026-12-05", "long")).toBe("Sábado, 5 de diciembre");
        expect(pipe.transform("2026-12-05", "medium")).toBe("5 dic 2026");
    });
});
