import { splitFieldPath } from "./field-path";

describe("splitFieldPath", () => {
    it.each([
        ["a", ["a"]],
        ["a.b", ["a", "b"]],
        ["items.0.amountInCents", ["items", "0", "amountInCents"]],
        ["items[0].amountInCents", ["items", "0", "amountInCents"]],
        ["a[1][2]", ["a", "1", "2"]],
    ])("divide %s", (field, expected) => {
        expect(splitFieldPath(field)).toEqual(expected);
    });

    it.each([
        "body",
        "query",
        "params",
        "",
        "a..b",
        ".a",
        "a.",
        "__proto__",
        "a.__proto__",
        "constructor",
        "x.prototype",
    ])("rechaza %j", (field) => {
        expect(splitFieldPath(field)).toBeNull();
    });
});
