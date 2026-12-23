import { Component, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { query } from "@app/testing/dom";
import { DebtsFiltersComponent } from "./debts-filters.component";

@Component({
    imports: [DebtsFiltersComponent],
    template: `<zx-debts-filters
        [state]="state()"
        [participation]="participation()"
        (stateChange)="states.push($event)"
        (participationChange)="participations.push($event)"
    />`,
})
class HostComponent {
    readonly state = signal<"todas" | "activas">("activas");
    readonly participation = signal<"todas" | "debo">("todas");
    readonly states: string[] = [];
    readonly participations: string[] = [];
}

function render() {
    const fixture = TestBed.createComponent(HostComponent);
    fixture.detectChanges();
    return { fixture, el: fixture.nativeElement as HTMLElement, host: fixture.componentInstance };
}

const chip = (el: HTMLElement, testid: string) => query(el, `[data-testid='${testid}']`);

describe("DebtsFiltersComponent", () => {
    it("tiene dos grupos con nombre y marca con aria-pressed el valor activo", () => {
        const { el } = render();
        const groups = [...el.querySelectorAll("[role='group']")].map((g) => g.getAttribute("aria-label"));
        expect(groups).toEqual(["Filtrar por estado", "Filtrar por dirección"]);
        expect(chip(el, "state-activas").getAttribute("aria-pressed")).toBe("true");
        expect(chip(el, "state-activas").className).toContain("bg-primary-container");
        expect(chip(el, "participation-todas").getAttribute("aria-pressed")).toBe("true");
        expect(chip(el, "state-todas").getAttribute("aria-pressed")).toBe("false");
        expect(chip(el, "state-todas").className).toContain("bg-surface-container");
    });

    it("elegir un chip emite su valor", () => {
        const { el, host } = render();
        chip(el, "state-todas").click();
        chip(el, "participation-debo").click();
        expect(host.states).toEqual(["todas"]);
        expect(host.participations).toEqual(["debo"]);
    });

    it("las flechas solo mueven el foco y no eligen", () => {
        const { el, host } = render();
        document.body.append(el);
        const first = chip(el, "state-todas");
        first.focus();
        first.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true, cancelable: true }));
        expect(document.activeElement).toBe(chip(el, "state-activas"));
        chip(el, "state-activas").dispatchEvent(
            new KeyboardEvent("keydown", { key: "ArrowLeft", bubbles: true, cancelable: true }),
        );
        expect(document.activeElement).toBe(first);
        expect(host.states).toEqual([]);
        el.remove();
    });
});
