import type { DialogRef } from "@angular/cdk/dialog";
import { Injector } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { positionModal } from "./modal-layout";
import type { ModalSize } from "./modal-session";

function fakeRef() {
    const overlayRef = { updateSize: vi.fn(), updatePositionStrategy: vi.fn() };
    return { ref: { overlayRef } as unknown as DialogRef, overlayRef };
}

describe("positionModal", () => {
    it.each<[ModalSize, string]>([
        ["md", "28rem"],
        ["lg", "32rem"],
        ["xl", "36rem"],
        ["2xl", "42rem"],
        ["3xl", "48rem"],
    ])("en escritorio el tamaño %s limita el ancho a %s", (size, width) => {
        const { ref, overlayRef } = fakeRef();
        positionModal(ref, TestBed.inject(Injector), false, size);
        expect(overlayRef.updateSize).toHaveBeenCalledWith({ width: "calc(100vw - 2rem)", maxWidth: width });
        expect(overlayRef.updatePositionStrategy).toHaveBeenCalledTimes(1);
    });

    it.each<ModalSize>(["md", "lg", "xl", "2xl", "3xl"])(
        "en móvil el tamaño %s se ignora y la hoja ocupa el ancho completo",
        (size) => {
            const { ref, overlayRef } = fakeRef();
            positionModal(ref, TestBed.inject(Injector), true, size);
            expect(overlayRef.updateSize).toHaveBeenCalledWith({ width: "100%", maxWidth: "100vw" });
        },
    );
});
