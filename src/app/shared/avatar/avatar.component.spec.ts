import { Component, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { query } from "@app/testing/dom";
import { AvatarComponent, initials, type AvatarSize, type AvatarTone } from "./avatar.component";

describe("initials", () => {
    it.each([
        ["ana lópez", "AL"],
        ["Ana", "A"],
        ["Ana María López", "AM"],
        ["  Ana    López  ", "AL"],
        ["", "?"],
        ["   ", "?"],
        [null, "?"],
        [undefined, "?"],
        ["álvaro núñez", "ÁN"],
        ["😀 Ana", "😀A"],
        ["Miembro ·30ad", "30"],
        ["Miembro ·E5F6", "E5"],
        ["Miembro Lopez", "ML"],
    ])("%j → %s", (name, expected) => {
        expect(initials(name)).toBe(expected);
    });
});

@Component({
    imports: [AvatarComponent],
    template: `<zx-avatar [name]="name()" [size]="size()" [tone]="tone()" />`,
})
class HostComponent {
    readonly name = signal<string | null>("Ana López");
    readonly size = signal<AvatarSize>("md");
    readonly tone = signal<AvatarTone>("primary");
}

describe("AvatarComponent", () => {
    function setup() {
        const fixture = TestBed.createComponent(HostComponent);
        fixture.detectChanges();
        return {
            fixture,
            host: fixture.componentInstance,
            avatar: query(fixture.nativeElement as HTMLElement, "zx-avatar"),
        };
    }

    it("muestra las iniciales, es decorativo y de tono primario", () => {
        const { avatar } = setup();
        expect(avatar.textContent.trim()).toBe("AL");
        expect(avatar.getAttribute("aria-hidden")).toBe("true");
        expect(avatar.classList.contains("bg-primary")).toBe(true);
        expect(avatar.classList.contains("rounded-full")).toBe(true);
    });

    it.each([
        ["sm", "w-7", "h-7"],
        ["md", "w-8", "h-8"],
        ["lg", "w-11", "h-11"],
        ["xl", "w-10", "h-10"],
        ["pair", "w-8", "h-8"],
        ["row", "w-9", "h-9"],
        ["hero", "w-12", "h-12"],
    ] as const)("tamaño %s", (size, width, height) => {
        const { fixture, host, avatar } = setup();
        host.size.set(size);
        fixture.detectChanges();
        expect(avatar.classList.contains(width)).toBe(true);
        expect(avatar.classList.contains(height)).toBe(true);
    });

    it.each([
        ["pair", "text-label-sm"],
        ["row", "text-label-sm"],
        ["hero", "text-title-md"],
    ] as const)("el tamaño %s usa %s como el mockup", (size, label) => {
        const { fixture, host, avatar } = setup();
        host.size.set(size);
        fixture.detectChanges();
        expect(avatar.classList.contains(label)).toBe(true);
    });

    it("tono neutral y sin nombre muestra «?»", () => {
        const { fixture, host, avatar } = setup();
        host.tone.set("neutral");
        host.name.set(null);
        fixture.detectChanges();
        expect(avatar.classList.contains("bg-surface-container")).toBe(true);
        expect(avatar.classList.contains("bg-primary")).toBe(false);
        expect(avatar.textContent.trim()).toBe("?");
    });

    it.each([
        ["muted", "bg-surface-container", "text-on-surface-variant"],
        ["container", "bg-primary-container", "text-on-primary-container"],
    ] as const)("tono %s", (tone, background, color) => {
        const { fixture, host, avatar } = setup();
        host.tone.set(tone);
        fixture.detectChanges();
        expect(avatar.classList.contains(background)).toBe(true);
        expect(avatar.classList.contains(color)).toBe(true);
        expect(avatar.classList.contains("bg-primary")).toBe(false);
    });
});
