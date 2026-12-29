import { signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { LimitsService } from "@app/core/limits/limits.service";

// Las vistas consultan el uso al montarse; sin esto cada prueba con HttpTestingController tendría que responderlo.
export function silenceLimits(): void {
    const pending = <T>() => new Promise<T>(() => undefined);
    TestBed.overrideProvider(LimitsService, {
        useValue: {
            version: signal(0).asReadonly(),
            mine: pending,
            household: pending,
            refresh: () => undefined,
        },
    });
}
