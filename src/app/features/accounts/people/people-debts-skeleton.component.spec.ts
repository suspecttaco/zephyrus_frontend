import { Component, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { query } from "@app/testing/dom";
import { PeopleDebtsSkeletonComponent } from "./people-debts-skeleton.component";

type Kind = "rows" | "lines" | "detail";

@Component({
    imports: [PeopleDebtsSkeletonComponent],
    template: `<zx-people-debts-skeleton [kind]="kind()" />`,
})
class HostComponent {
    readonly kind = signal<Kind>("rows");
}

function render(kind: Kind) {
    const fixture = TestBed.createComponent(HostComponent);
    fixture.componentInstance.kind.set(kind);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
}

describe("PeopleDebtsSkeletonComponent", () => {
    it.each(["rows", "lines", "detail"] as const)("%s se anuncia como ocupado y es decorativo por dentro", (kind) => {
        const host = query(render(kind), "zx-people-debts-skeleton");
        expect(host.getAttribute("role")).toBe("status");
        expect(host.getAttribute("aria-busy")).toBe("true");
        expect(host.querySelector("[aria-hidden='true'] .zx-skeleton-block")).not.toBeNull();
    });

    it("rows repite tres filas con avatar redondo y lines dos renglones", () => {
        expect(render("rows").querySelectorAll(".divide-y > div")).toHaveLength(3);
        TestBed.resetTestingModule();
        expect(render("lines").querySelectorAll(".h-12")).toHaveLength(2);
    });
});
