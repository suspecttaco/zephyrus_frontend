import { ApplicationRef, Component } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { provideRouter } from "@angular/router";
import { queryButton, required } from "@app/testing/dom";
import { NavMenuComponent, type NavMenuGroup } from "./nav-menu.component";
import { NAV_ITEMS } from "./nav-items";

const items = NAV_ITEMS.slice(0, 3);
const groups: NavMenuGroup[] = [{ items }];

@Component({
    imports: [NavMenuComponent],
    template: `<zx-nav-menu title="Pagos" label="Menú Pagos" [groups]="groups" [activeIds]="active" [active]="true" />`,
})
class HostComponent {
    readonly groups = groups;
    readonly active = new Set([items[1]?.id ?? ""]);
}

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

describe("NavMenuComponent", () => {
    afterEach(() => {
        document.querySelectorAll(".cdk-overlay-container").forEach((node) => {
            node.replaceChildren();
        });
        document.body.replaceChildren();
    });

    it("abre un panel con un enlace por entrada y marca aria-current solo en la activa", async () => {
        TestBed.configureTestingModule({ providers: [provideRouter([])] });
        const fixture = TestBed.createComponent(HostComponent);
        document.body.append(fixture.nativeElement as HTMLElement);
        fixture.detectChanges();
        const trigger = queryButton(fixture.nativeElement as HTMLElement, "button");
        expect(trigger.getAttribute("aria-current")).toBe("true");
        trigger.click();
        const app = TestBed.inject(ApplicationRef);
        app.tick();
        await wait(0);
        app.tick();
        const panel = required(document.querySelector("[data-popover-panel]"), "el panel");
        expect(panel.getAttribute("aria-label")).toBe("Menú Pagos");
        const links = [...panel.querySelectorAll("a")];
        expect(links).toHaveLength(items.length);
        expect(links.filter((a) => a.getAttribute("aria-current") === "page")).toHaveLength(1);
        expect(links[1]?.getAttribute("aria-current")).toBe("page");
    });
});
