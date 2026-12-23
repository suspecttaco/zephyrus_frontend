import { TestBed } from "@angular/core/testing";
import { signal } from "@angular/core";
import { ActiveGroup } from "@app/core/groups";
import { GroupPanelLink } from "./group-panel-link.service";

function setup(id: string | null) {
    const activeId = signal<string | null>(id);
    TestBed.configureTestingModule({ providers: [{ provide: ActiveGroup, useValue: { activeId } }] });
    return { activeId, link: TestBed.inject(GroupPanelLink) };
}

describe("GroupPanelLink", () => {
    it("con grupo activo apunta a su panel", () => {
        const { link } = setup("g-1");
        expect(link.commands()).toEqual(["/grupo", "g-1"]);
        expect(link.url()).toBe("/grupo/g-1");
    });

    it("sin grupo activo apunta a la lista de grupos", () => {
        const { link } = setup(null);
        expect(link.commands()).toEqual(["/grupo"]);
        expect(link.url()).toBe("/grupo");
    });

    it("sigue al hogar activo cuando cambia", () => {
        const { activeId, link } = setup("g-1");
        activeId.set("g-2");
        expect(link.url()).toBe("/grupo/g-2");
    });
});
