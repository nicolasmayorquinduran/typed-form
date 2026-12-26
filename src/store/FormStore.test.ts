import { describe, expect, it, vi } from "vitest";
import {
  FieldsetComponentAdapter,
  InputComponentAdapter,
  SelectComponentAdapter,
} from "../component/ComponentAdapter.js";
import type { FieldsetType, InputType, SelectType, SnapshotForType } from "../component/types.js";
import type { ElementSnapshot, InputSnapshot, SelectSnapshot } from "../element/snapshots.js";
import { createTypedForm } from "../form/TypedForm.js";
import { ValidationResultEnum } from "../validation/types.js";
import { FormStore } from "./FormStore.js";
import { submitForm } from "./submitForm.js";

// The elements are plain objects that change: the store needs neither a framework nor a DOM.

const { Valid, Invalid, NotApplicable } = ValidationResultEnum;

type Mutable<T> = { -readonly [K in keyof T]: T[K] };
type Fake<Snapshot extends ElementSnapshot> = Mutable<Snapshot> & { isFocused?: boolean };

const focus = (element: { isFocused?: boolean }) => void (element.isFocused = true);
const blur = (element: { isFocused?: boolean }) => void (element.isFocused = false);
const read = <Snapshot extends ElementSnapshot>({ isFocused: _isFocused, ...snapshot }: Fake<Snapshot>) => snapshot as unknown as Snapshot;

class Input<Type extends InputType> extends InputComponentAdapter<Type, Fake<InputSnapshot>> {
  read = read<InputSnapshot>;
  focus = focus;
  blur = blur;
  override clear(element: Fake<InputSnapshot>) {
    Object.assign(element, { value: "", badInput: false, files: [] });
  }
}
class Select<Type extends SelectType> extends SelectComponentAdapter<Type, Fake<SelectSnapshot>> {
  read = read<SelectSnapshot>;
  focus = focus;
  blur = blur;
}
class Fieldset<Type extends FieldsetType> extends FieldsetComponentAdapter<Type, Fake<SnapshotForType<Type>>> {
  read = read<SnapshotForType<Type>>;
  focus = focus;
  blur = blur;
}

const input = (type: string, changes: Partial<InputSnapshot> = {}): Fake<InputSnapshot> => ({
  disabled: false,
  type,
  value: "",
  badInput: false,
  checked: false,
  files: [],
  ...changes,
});
const select = (selected: string, ...values: string[]): Fake<SelectSnapshot> => ({
  disabled: false,
  multiple: false,
  options: values.map((value) => ({ value, selected: value === selected, disabled: false })),
});

interface User {
  name: string;
  age: number;
  country: string;
  plan: string;
  photos: File[];
  emails: string[];
}

const user = createTypedForm<User>()({
  fields: {
    name: {
      Adapter: new Input({ type: "text" }),
      toPayload: ({ controlValue }) => controlValue,
      rules: { required: { parameter: true }, maxLength: { parameter: 9 } },
    },
    age: { Adapter: new Input({ type: "number" }), toPayload: ({ controlValue }) => controlValue },
    country: { Adapter: new Select({ type: "select-one" }), toPayload: ({ controlValue }) => controlValue },
    plan: { Adapter: new Fieldset({ type: "radio" }), toPayload: ({ controlValue }) => controlValue },
    photos: { Adapter: new Input({ type: "file" }), toPayload: ({ controlValue }) => [...controlValue] },
    emails: { Adapter: new Fieldset({ type: "email" }), toPayload: ({ items }) => items.map((item) => item.controlValue) },
  },
});

const createStore = (form = user) => new FormStore(form);
const microtasks = () => new Promise<void>((resolve) => queueMicrotask(resolve));

describe("FormStore", () => {
  it("tells its listeners about each change, until they leave", () => {
    const store = createStore();
    const listener = vi.fn();
    const stop = store.subscribe(listener);
    store.update((form) => form.setControlValue({ name: "Ada" }));
    store.update((form) => form);
    expect(listener).toHaveBeenCalledOnce();
    expect(store.getForm().controls.name.controlValue).toBe("Ada");
    stop();
    store.update((form) => form.reset());
    expect(listener).toHaveBeenCalledOnce();
  });

  it("gives the same connection for the same element", () => {
    const store = createStore();
    expect(store.connect("name")).toBe(store.connect("name"));
    expect(store.connect("plan", "a")).not.toBe(store.connect("plan", "b"));
    expect(store.names).toEqual(["name", "age", "country", "plan", "photos", "emails"]);
  });

  describe("an element", () => {
    it("is read when it's mounted and when it changes, and keeps its value when it leaves", () => {
      const store = createStore();
      const name = store.connect("name");
      const element = input("text");
      name.attach(element);
      expect(store.getForm().hasChanged).toBe(false);
      element.value = "Ada";
      name.changed(element);
      name.focused();
      expect(name.control).toMatchObject({ controlValue: "Ada", isFocused: true });
      name.blurred();
      expect(name.control).toMatchObject({ isFocused: false, isTouched: true });
      expect(store.getForm().focusField("name")).toBe(true);
      expect(element.isFocused).toBe(true);
      name.detach();
      expect(name.control?.controlValue).toBe("Ada");
      expect(store.getForm().focusField("name")).toBe(false);
    });

    it("knows what it has to show", () => {
      const store = createStore(user.patchControlValue({ name: "Ada", plan: "pro", country: "co" }));
      expect(store.connect("name")).toMatchObject({ view: { value: "Ada" }, attributes: { name: "name", type: "text", required: true, maxLength: 9 } });
      expect(store.connect("plan", "pro")).toMatchObject({ view: { value: "pro", checked: true }, attributes: { name: "plan", type: "radio" } });
      expect(store.connect("plan", "basic").view).toEqual({ value: "basic", checked: false });
      expect(store.connect("country").view).toEqual({ value: "co" });
      expect(store.connect("photos").view).toEqual({});
      expect(store.connect("emails", "new")).toMatchObject({ control: undefined, view: { value: "" }, attributes: { name: "emails", type: "email" } });
    });

    it("is invalid only once it's touched", () => {
      const name = createStore().connect("name");
      expect(name.isInvalid).toBe(false);
      name.blurred();
      expect(name.isInvalid).toBe(true);
    });
  });

  describe("sync", () => {
    it("reads what the app changed in the elements", () => {
      const store = createStore();
      const element = input("text");
      store.connect("name").attach(element);
      element.disabled = true;
      store.sync();
      expect(store.getForm().controls.name.validationState.result).toBe(NotApplicable);
      element.disabled = false;
      store.syncField("age");
      expect(store.getForm().controls.name.isDisabled).toBe(true);
      store.syncField("name");
      expect(store.getForm().controls.name.isDisabled).toBe(false);
    });

    it("keeps an option that hasn't loaded yet", () => {
      const store = createStore(user.patchControlValue({ country: "co" }));
      const element = select("");
      store.connect("country").attach(element);
      store.sync();
      expect(store.getForm().controls.country).toMatchObject({ controlValue: "co", validationState: { result: Invalid } });
      element.options = select("co", "es", "co").options;
      store.sync();
      expect(store.getForm().controls.country).toMatchObject({ controlValue: "co", validationState: { result: Valid } });
      expect(store.getForm().hasChanged).toBe(false);
    });

    it("empties what the form removed and the element still has", () => {
      const store = createStore();
      const age = input("number");
      const photos = input("file");
      store.connect("age").attach(age);
      store.connect("photos").attach(photos);
      age.badInput = true;
      photos.files = [new File(["a"], "photo.png")];
      store.connect("age").changed(age);
      store.connect("photos").changed(photos);
      expect(store.getForm().controls.photos.controlValue).toHaveLength(1);
      store.update((form) => form.reset());
      store.sync();
      expect(age.badInput).toBe(false);
      expect(photos.files).toEqual([]);
      expect(store.getForm().hasChanged).toBe(false);
    });

    it("doesn't bring back an item that was removed", () => {
      const store = createStore();
      store.connect("emails", 1).attach(input("email"));
      store.update((form) => form.removeItem("emails", 1));
      store.sync();
      expect(store.getForm().controls.emails.items).toEqual([]);
    });
  });

  describe("a radio group", () => {
    const mountPlans = () => {
      const store = createStore();
      const [basic, pro] = ["basic", "pro"].map((value) => store.connect("plan", value));
      basic!.attach(input("radio", { value: "basic" }));
      pro!.attach(input("radio", { value: "pro", checked: true }));
      return { store, basic: basic!, pro: pro! };
    };

    it("keeps its value when the whole group leaves", async () => {
      const { store, basic, pro } = mountPlans();
      pro.detach();
      basic.detach();
      await microtasks();
      expect(store.getForm().controls.plan.controlValue).toBe("pro");
    });

    it("loses it when only the checked one leaves", async () => {
      const { store, pro } = mountPlans();
      pro.detach();
      await microtasks();
      expect(store.getForm().controls.plan.controlValue).toBe("");
    });
  });

  describe("a component without a native element", () => {
    it("sets its value, and gives its focus and its disabled", () => {
      const store = createStore();
      const country = store.connect("country");
      const target = { disabled: false, focus: vi.fn() };
      country.attachTarget(target);
      expect(store.getForm().hasChanged).toBe(false);
      country.setValue("co");
      expect(country.control).toMatchObject({ controlValue: "co", validationState: { result: Valid } });
      expect(store.getForm().hasChanged).toBe(true);
      store.getForm().focusField("country");
      expect(target.focus).toHaveBeenCalledOnce();
      target.disabled = true;
      store.sync();
      expect(country.control?.isDisabled).toBe(true);
    });

    it("can be an item of a list", () => {
      const store = createStore();
      const [first, second] = [store.connect("emails", 1), store.connect("emails", 2)];
      first.attachTarget({ focus: vi.fn() });
      second.attachTarget({ focus: vi.fn() });
      first.setValue("a@b.co");
      second.setValue("c@d.co");
      expect(store.getForm().controls.emails.controlValue).toEqual([
        { key: 1, controlValue: "a@b.co" },
        { key: 2, controlValue: "c@d.co" },
      ]);
      second.detach();
      second.setValue("e@f.co");
      expect(store.getForm().controls.emails.items.map(({ control }) => control.controlValue)).toEqual(["a@b.co", "e@f.co"]);
    });
  });
});

describe("submitForm", () => {
  const login = createTypedForm<{ name: string }>()({
    fields: { name: { Adapter: new Input({ type: "text" }), toPayload: ({ controlValue }) => controlValue, rules: { required: { parameter: true } } } },
  });

  it("gives the payload", () => {
    const [onValid, onInvalid] = [vi.fn(), vi.fn()];
    const store = new FormStore(login);
    store.connect("name").attach(input("text", { value: "Ada" }));
    submitForm(store, onValid, onInvalid);
    expect(onValid).toHaveBeenCalledWith({ name: "Ada" });
    expect(onInvalid).not.toHaveBeenCalled();
  });

  it("without a payload, touches the fields and focuses the first invalid one, also without `onInvalid`", () => {
    const onValid = vi.fn();
    const store = new FormStore(login);
    const element = input("text");
    store.connect("name").attach(element);
    submitForm(store, onValid);
    expect(onValid).not.toHaveBeenCalled();
    expect(store.connect("name").isInvalid).toBe(true);
    expect(element.isFocused).toBe(true);
  });
});
