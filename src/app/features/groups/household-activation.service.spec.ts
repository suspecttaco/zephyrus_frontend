import { signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { ActiveGroup } from "@app/core/groups";
import { GROUP_ID, OTHER_GROUP_ID } from "@app/core/groups/group-fixtures";
import { ToastService } from "@app/shared";
import { HouseholdActivation } from "./household-activation.service";

function setup(known: string[], initial: string | null) {
    const activeId = signal<string | null>(initial);
    const select = vi.fn((id: string) => {
        if (known.includes(id)) {
            activeId.set(id);
        }
    });
    TestBed.configureTestingModule({
        providers: [{ provide: ActiveGroup, useValue: { activeId, select } }],
    });
    const toasts = () =>
        TestBed.inject(ToastService)
            .toasts()
            .map((toast) => [toast.variant, toast.message]);
    return { activation: TestBed.inject(HouseholdActivation), select, activeId, toasts };
}

afterEach(() => {
    TestBed.inject(ToastService).clear();
});

describe("HouseholdActivation", () => {
    it("activa otro grupo y avisa con «Hogar activo: {grupo}»", () => {
        const { activation, select, activeId, toasts } = setup([GROUP_ID, OTHER_GROUP_ID], OTHER_GROUP_ID);
        activation.activate({ id: GROUP_ID, name: "Familia Gómez" });
        expect(select).toHaveBeenCalledWith(GROUP_ID);
        expect(activeId()).toBe(GROUP_ID);
        expect(toasts()).toEqual([["info", "Hogar activo: Familia Gómez"]]);
    });

    it("activa también cuando todavía no hay hogar activo", () => {
        const { activation, activeId, toasts } = setup([GROUP_ID], null);
        activation.activate({ id: GROUP_ID, name: "Familia Gómez" });
        expect(activeId()).toBe(GROUP_ID);
        expect(toasts()).toHaveLength(1);
    });

    it("con ese grupo ya activo no selecciona ni avisa", () => {
        const { activation, select, toasts } = setup([GROUP_ID], GROUP_ID);
        activation.activate({ id: GROUP_ID, name: "Familia Gómez" });
        expect(select).not.toHaveBeenCalled();
        expect(toasts()).toEqual([]);
    });

    it("si el grupo no está en la lista de hogares no cambia nada y tampoco avisa", () => {
        const { activation, activeId, toasts } = setup([OTHER_GROUP_ID], OTHER_GROUP_ID);
        activation.activate({ id: GROUP_ID, name: "Familia Gómez" });
        expect(activeId()).toBe(OTHER_GROUP_ID);
        expect(toasts()).toEqual([]);
    });
});
