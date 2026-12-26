import { describe, expect, expectTypeOf, it, vi } from "vitest";
import { DomFieldsetAdapter, DomInputAdapter, DomSelectAdapter, DomTextareaAdapter, type DomElementFor } from "./index.js";

// Only what each adapter takes from an element. With real ones they are tested in the framework packages.

const input = (changes: object = {}) =>
  ({ type: "text", value: "a", disabled: false, validity: { badInput: false }, checked: false, files: null, focus: vi.fn(), blur: vi.fn(), ...changes }) as unknown as HTMLInputElement;
const select = { type: "select-one", disabled: true, multiple: false, options: [{ value: "co", selected: true, disabled: false, text: "Colombia" }] } as unknown as HTMLSelectElement;
const textarea = { type: "textarea", value: "hello", disabled: false } as unknown as HTMLTextAreaElement;

const inputSnapshot = { type: "text", value: "a", disabled: false, badInput: false, checked: false, files: [] };
const selectSnapshot = { disabled: true, multiple: false, options: [{ value: "co", selected: true, disabled: false }] };
const textareaSnapshot = { disabled: false, value: "hello" };

describe("the DOM adapters", () => {
  it("read their element", () => {
    expect(new DomInputAdapter({ type: "text" }).read(input())).toEqual(inputSnapshot);
    expect(new DomSelectAdapter({ type: "select-one" }).read(select)).toEqual(selectSnapshot);
    expect(new DomTextareaAdapter().read(textarea)).toEqual(textareaSnapshot);
  });

  it("a fieldset reads the element of its type", () => {
    expect(new DomFieldsetAdapter({ type: "text" }).read(input())).toEqual(inputSnapshot);
    expect(new DomFieldsetAdapter({ type: "select-one" }).read(select)).toEqual(selectSnapshot);
    expect(new DomFieldsetAdapter({ type: "textarea" }).read(textarea)).toEqual(textareaSnapshot);
    expectTypeOf<DomElementFor<"radio">>().toEqualTypeOf<HTMLInputElement>();
    expectTypeOf<DomElementFor<"select-multiple">>().toEqualTypeOf<HTMLSelectElement>();
  });

  it("focus it, blur it and empty it", () => {
    const element = input();
    const adapter = new DomInputAdapter({ type: "text" });
    adapter.focus(element, { preventScroll: true });
    adapter.blur(element);
    adapter.clear(element);
    expect(element.focus).toHaveBeenCalledWith({ preventScroll: true });
    expect(element.blur).toHaveBeenCalledOnce();
    expect(element.value).toBe("");
  });
});
