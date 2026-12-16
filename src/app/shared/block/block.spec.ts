import { Subject, of, throwError } from "rxjs";
import { Block } from "./block";

describe("Block.refresh", () => {
    it("desde idle equivale a load", () => {
        const block = new Block<number>();
        const source = new Subject<number>();
        block.refresh(source);
        expect(block.state().status).toBe("loading");
        source.next(7);
        expect(block.state()).toEqual({ status: "ready", data: 7, error: null });
    });

    it("tras un error equivale a load y vuelve a cargar", () => {
        const block = new Block<number>();
        block.load(throwError(() => new Error("x")));
        expect(block.state().status).toBe("error");
        block.refresh(of(3));
        expect(block.state()).toEqual({ status: "ready", data: 3, error: null });
    });

    it("con datos no cambia el estado mientras espera y los reemplaza al llegar", () => {
        const block = new Block<number>();
        block.load(of(1));
        const source = new Subject<number>();
        block.refresh(source);
        expect(block.state()).toEqual({ status: "ready", data: 1, error: null });
        expect(block.loading()).toBe(false);
        source.next(2);
        expect(block.state()).toEqual({ status: "ready", data: 2, error: null });
    });

    it("un fallo conserva los datos, no cambia a error y no llama a onError", () => {
        const onError = vi.fn();
        const block = new Block<number>(onError);
        block.load(of(1));
        block.refresh(throwError(() => new Error("x")));
        expect(block.state()).toEqual({ status: "ready", data: 1, error: null });
        expect(onError).not.toHaveBeenCalled();
    });

    it("avisa del fallo al llamador sin tocar el estado", () => {
        const block = new Block<number>();
        block.load(of(1));
        const onFailure = vi.fn();
        const failure = new Error("x");
        block.refresh(
            throwError(() => failure),
            onFailure,
        );
        expect(onFailure).toHaveBeenCalledWith(failure);
        expect(block.state().data).toBe(1);
    });

    it("descarta la respuesta tardía de una recarga superada", () => {
        const block = new Block<number>();
        block.load(of(1));
        const first = new Subject<number>();
        const second = new Subject<number>();
        block.refresh(first);
        block.refresh(second);
        second.next(3);
        first.next(2);
        expect(block.state().data).toBe(3);
    });

    it("no pisa una carga en curso", () => {
        const block = new Block<number>();
        const load = new Subject<number>();
        block.load(load);
        const source = new Subject<number>();
        block.refresh(source);
        expect(source.observed).toBe(false);
        load.next(5);
        expect(block.state().data).toBe(5);
    });

    it("tras reset una respuesta de refresh pendiente no resucita los datos", () => {
        const block = new Block<number>();
        block.load(of(1));
        const source = new Subject<number>();
        block.refresh(source);
        block.reset();
        source.next(9);
        expect(block.state()).toEqual({ status: "idle", data: null, error: null });
    });
});

describe("Block.update", () => {
    it("cambia los datos cargados sin tocar el estado", () => {
        const block = new Block<{ n: number }>();
        block.load(of({ n: 1 }));
        block.update((data) => ({ n: data.n + 1 }));
        expect(block.state()).toEqual({ status: "ready", data: { n: 2 }, error: null });
    });

    it("sin datos no hace nada", () => {
        const block = new Block<{ n: number }>();
        const change = vi.fn((data: { n: number }) => data);
        block.update(change);
        expect(change).not.toHaveBeenCalled();
        expect(block.state().status).toBe("idle");
    });
});
