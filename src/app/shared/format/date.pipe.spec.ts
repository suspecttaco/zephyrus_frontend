import { ChangeDetectionStrategy, Component } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { NOW, TIME_ZONE } from "./clock";
import { DatePipe } from "./date.pipe";
import { setFormat } from "./format-settings";

@Component({
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [DatePipe],
    template: `<span>{{ "2026-12-06" | zxDate: "long" }}</span>`,
})
class HostComponent {}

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

    it("es impuro y una plantilla OnPush cambia con el locale sin markForCheck", async () => {
        TestBed.configureTestingModule({
            providers: [
                { provide: NOW, useValue: () => new Date("2026-12-05T18:00:00Z") },
                { provide: TIME_ZONE, useValue: "America/Mexico_City" },
            ],
        });
        const fixture = TestBed.createComponent(HostComponent);
        await fixture.whenStable();
        const text = () => (fixture.nativeElement as HTMLElement).textContent;
        expect(text()).toBe("Domingo, 6 de diciembre");
        setFormat({ locale: "en-US", currency: "USD" });
        await fixture.whenStable();
        expect(text()).toBe("Sunday, December 6");
    });
});
