import { describe, expect, expectTypeOf, it, vi } from "vitest";
import type { FormArrayControl } from "../control/FormArrayControl.js";
import type { FormControl } from "../control/FormControl.js";
import type { ElementSnapshot, InputSnapshot, SelectSnapshot, TextareaSnapshot } from "../element/snapshots.js";
import { ElementKind } from "../element/types.js";
import { UnsupportedTypeError } from "../errors.js";
import { createTypedForm, defineFields } from "../form/TypedForm.js";
import {
  FieldsetComponentAdapter,
  InputComponentAdapter,
  SelectComponentAdapter,
  TextareaComponentAdapter,
  type AnyComponentAdapter,
} from "./ComponentAdapter.js";
import { readElement, shapeOf, type ShapeOf } from "./shape.js";
import { kindByType, type FieldsetType, type InputType, type SelectType, type SnapshotForType } from "./types.js";

// A small "framework": its elements hold their snapshot

class FakeElement<Snapshot extends ElementSnapshot> {
  readonly focus = vi.fn<(options?: FocusOptions) => void>();
  readonly blur = vi.fn<() => void>();
  constructor(readonly snapshot: Snapshot) {}
}

const read = <Snapshot extends ElementSnapshot>(element: FakeElement<Snapshot>): Snapshot => element.snapshot;
const focus = (element: FakeElement<ElementSnapshot>, options?: FocusOptions) => element.focus(options);
const blur = (element: FakeElement<ElementSnapshot>) => element.blur();

class Input<Type extends InputType> extends InputComponentAdapter<Type, FakeElement<InputSnapshot>, string, string> {
  read = read<InputSnapshot>;
  focus = focus;
  blur = blur;
  render(label: string) {
    return `${label}: ${this.componentEntries.type}`;
  }
}

class Textarea extends TextareaComponentAdapter<FakeElement<TextareaSnapshot>, string, string> {
  read = read<TextareaSnapshot>;
  focus = focus;
  blur = blur;
  render = (label: string) => label;
}

class Select<Type extends SelectType> extends SelectComponentAdapter<Type, FakeElement<SelectSnapshot>, string, string> {
  read = read<SelectSnapshot>;
  focus = focus;
  blur = blur;
  render = (label: string) => label;
}

class Fieldset<Type extends FieldsetType> extends FieldsetComponentAdapter<
  Type,
  FakeElement<SnapshotForType<Type>>,
  string,
  string
> {
  read = read<SnapshotForType<Type>>;
  focus = focus;
  blur = blur;
  render = (label: string) => label;
}

/** What an app writes: only its type and its render. */
class CustomEmail extends Input<"email"> {
  constructor() {
    super({ type: "email" });
  }
  override render(label: string) {
    return `custom ${label}`;
  }
}

const input = (changes: Partial<InputSnapshot> = {}) =>
  new FakeElement<InputSnapshot>({
    disabled: false,
    type: "text",
    value: "",
    badInput: false,
    checked: false,
    files: [],
    ...changes,
  });

const singleTypes = (Object.keys(kindByType) as FieldsetType[]).filter(
  (type): type is InputType => !["radio", "textarea", "select-one", "select-multiple"].includes(type),
);

describe("the kind of a component adapter", () => {
  it("covers every kind", () => {
    expect(new Set(Object.values(kindByType))).toEqual(new Set(Object.values(ElementKind)));
  });

  it.each(singleTypes)("an input of type %s has that kind", (type) => {
    expect(shapeOf(new Input({ type }))).toEqual({ kind: `input:${type}`, array: false });
  });

  it("a textarea and both selects have theirs", () => {
    expect(shapeOf(new Textarea())).toEqual({ kind: ElementKind.Textarea, array: false });
    expect(shapeOf(new Select({ type: "select-one" }))).toEqual({ kind: ElementKind.Select, array: false });
    expect(shapeOf(new Select({ type: "select-multiple" }))).toEqual({ kind: ElementKind.SelectMultiple, array: false });
  });

  it("a fieldset is a list of its type, except with radios, which have a single value", () => {
    expect(shapeOf(new Fieldset({ type: "checkbox" }))).toEqual({ kind: ElementKind.Checkbox, array: true });
    expect(shapeOf(new Fieldset({ type: "textarea" }))).toEqual({ kind: ElementKind.Textarea, array: true });
    expect(shapeOf(new Fieldset({ type: "select-multiple" }))).toEqual({ kind: ElementKind.SelectMultiple, array: true });
    expect(shapeOf(new Fieldset({ type: "radio" }))).toEqual({ kind: ElementKind.RadioGroup, array: false });
  });

  it("a subclass of the app keeps the kind of the class it extends", () => {
    const adapter = new CustomEmail();
    expect(shapeOf(adapter)).toEqual({ kind: ElementKind.Email, array: false });
    expect(adapter.render("Email")).toBe("custom Email");
  });

  it("throws UnsupportedTypeError for a type that its tag can't have", () => {
    const untyped = (type: string) => ({ type }) as unknown as { type: "text" };
    expect(() => shapeOf(new Input(untyped("submit")))).toThrow(UnsupportedTypeError);
    expect(() => shapeOf(new Input(untyped("radio")))).toThrow("use a fieldset adapter");
    expect(() => shapeOf(new Input(untyped("select-one")))).toThrow(UnsupportedTypeError);
    expect(() => shapeOf(new Select(untyped("text") as never))).toThrow(UnsupportedTypeError);
    expect(() => shapeOf(new Fieldset(untyped("submit")))).toThrow(UnsupportedTypeError);
  });
});

describe("readElement", () => {
  it("holds what the adapter read, and reaches that element", () => {
    const element = input({ value: "ada" });
    const reading = readElement(new Input({ type: "text" }), element);
    expect(reading.snapshot).toEqual(element.snapshot);

    expect(reading.focus({ preventScroll: true })).toBe(true);
    expect(element.focus).toHaveBeenCalledWith({ preventScroll: true });
    reading.blur();
    expect(element.blur).toHaveBeenCalledOnce();
  });

  it("two forms that share an adapter focus their own element", () => {
    const form = createTypedForm<{ name: string }>()({
      fields: { name: { Adapter: new Input({ type: "text" }), toPayload: ({ controlValue }) => controlValue } },
    });
    const [first, second] = [input(), input()];
    const firstForm = form.updateField("name", first);
    form.updateField("name", second);
    firstForm.focusField("name");
    expect(first.focus).toHaveBeenCalledOnce();
    expect(second.focus).not.toHaveBeenCalled();
  });
});

// Checked by `npm run typecheck`: each `@ts-expect-error` fails when its line compiles.
describe("the types of a field, inferred from its adapter", () => {
  interface Profile {
    email: string;
    age: number;
    plan: string;
    tags: string[];
    colors: string[];
    bio?: string;
  }

  const profile = createTypedForm<Profile>()({
    fields: {
      email: {
        Adapter: new CustomEmail(),
        toPayload: ({ controlValue }) => `Email:${controlValue}`,
        rules: { minLength: { parameter: 3 } },
      },
      age: { Adapter: new Input({ type: "number" }), toPayload: ({ controlValue }) => controlValue, rules: { min: { parameter: 18 } } },
      plan: { Adapter: new Fieldset({ type: "radio" }), toPayload: ({ controlValue }) => controlValue },
      tags: { Adapter: new Select({ type: "select-multiple" }), toPayload: ({ controlValue }) => [...controlValue] },
      colors: {
        Adapter: new Fieldset({ type: "checkbox" }),
        toPayload: ({ items }) => items.filter((item) => item.checked).map((item) => String(item.key)),
        arrayRules: { minLength: { parameter: 1 } },
      },
      bio: { Adapter: new Textarea(), toPayload: ({ controlValue }) => controlValue || undefined },
    },
    subscriptions: {
      email: ({ on }) =>
        on("age", "controlValue", (age, email) => {
          expectTypeOf(age).toEqualTypeOf<number>();
          return email;
        }),
    },
  });

  it("each control has the type of its kind", () => {
    expectTypeOf(profile.controls.email).toEqualTypeOf<FormControl<ElementKind.Email>>();
    expectTypeOf(profile.controls.age.controlValue).toEqualTypeOf<number>();
    expectTypeOf(profile.controls.plan).toEqualTypeOf<FormControl<ElementKind.RadioGroup>>();
    expectTypeOf(profile.controls.tags.controlValue).toEqualTypeOf<readonly string[]>();
    expectTypeOf(profile.controls.colors).toEqualTypeOf<FormArrayControl<ElementKind.Checkbox>>();
    expectTypeOf(profile.controls.bio).toEqualTypeOf<FormControl<ElementKind.Textarea>>();
  });

  it("and works with them at runtime", () => {
    const form = profile
      .setControlValue({ email: "ada@work.com", age: 36, tags: [] })
      .updateField("colors", input({ type: "checkbox", value: "on", checked: true }), "red")
      .updateField("colors", input({ type: "checkbox", value: "on" }), "blue");
    expect(form.getPayload()).toEqual({
      email: "Email:ada@work.com",
      age: 36,
      plan: "",
      tags: [],
      colors: ["red"],
      bio: undefined,
    });
  });

  it("the form gives the adapter of each field, and its shape says what `render` takes", () => {
    const Adapter = new CustomEmail();
    const form = createTypedForm<{ email: string }>()({ fields: { email: { Adapter, toPayload: ({ controlValue }) => controlValue } } });
    expect(form.adapterOf("email")).toBe(Adapter);
    expectTypeOf<ShapeOf<CustomEmail>["context"]>().toEqualTypeOf<string>();
  });

  it("rejects what doesn't fit the adapter", () => {
    const Adapter = new Input({ type: "number" });
    const define = createTypedForm<{ age: number }>();
    const toPayload = () => 1;
    // @ts-expect-error a number has no `minLength`
    define({ fields: { age: { Adapter, toPayload, rules: { minLength: { parameter: 1 } } } } });
    // @ts-expect-error only a list has `arrayRules`
    define({ fields: { age: { Adapter, toPayload, arrayRules: { minLength: { parameter: 1 } } } } });
    // @ts-expect-error the payload needs a number
    define({ fields: { age: { Adapter, toPayload: ({ controlValue }) => `Age:${controlValue}` } } });
    // @ts-expect-error a field without an adapter
    expect(() => define({ fields: { age: { toPayload } } })).toThrow();

    const form = define({ fields: { age: { Adapter, toPayload } } });
    // @ts-expect-error this adapter reads another element
    expect(() => form.updateField("age", "not an element")).toThrow();
    // @ts-expect-error a type that doesn't exist
    new Input({ type: "emial" });
    // @ts-expect-error a radio goes in a fieldset
    new Input({ type: "radio" });
    // @ts-expect-error the type must be known when it compiles
    new Input({ type: "text" as string });
  });

  it("rejects a field that the payload doesn't have", () => {
    const name = { Adapter: new Input({ type: "text" }), toPayload: () => "Ada" };
    // @ts-expect-error `surname` is not in the payload
    createTypedForm<{ name: string }>()({ fields: { name, surname: name } });
    // @ts-expect-error neither when the fields are apart
    defineFields<{ name: string }>()({ name, surname: name });
  });

  it("rejects an adapter whose type could be one of several", () => {
    const type = "text" as "text" | "number";
    const toPayload = () => "Ada";
    // @ts-expect-error it would accept the rules of a text and of a number
    createTypedForm<{ name: string }>()({ fields: { name: { Adapter: new Input({ type }), toPayload } } });
    const select = "select-one" as "select-one" | "select-multiple";
    // @ts-expect-error the same in a select
    createTypedForm<{ name: string }>()({ fields: { name: { Adapter: new Select({ type: select }), toPayload } } });
  });

  it("rejects a fieldset that reads another element", () => {
    class Wrong extends FieldsetComponentAdapter<"email", FakeElement<SelectSnapshot>, string, string> {
      // @ts-expect-error an email is read from an input, not from a select
      read = read<SelectSnapshot>;
      focus = focus;
      blur = blur;
      render = (label: string) => label;
    }
    expect(Wrong).toBeTypeOf("function");
  });

  it("any adapter fits AnyComponentAdapter", () => {
    expectTypeOf<Input<"email"> | Textarea | Select<"select-multiple"> | Fieldset<"radio">>().toExtend<AnyComponentAdapter>();
  });
});
