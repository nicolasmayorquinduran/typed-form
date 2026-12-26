import type { AnyComponentAdapter } from "../component/ComponentAdapter.js";
import { readElement } from "../component/shape.js";
import { FormArrayControl } from "../control/FormArrayControl.js";
import type { FormControl } from "../control/FormControl.js";
import type { ControlAttributes } from "../control/types.js";
import type { ElementAdapter } from "../element/adapter.js";
import type { ElementSnapshot } from "../element/snapshots.js";
import { ElementKind, type ItemKind } from "../element/types.js";
import { createControl } from "../kind/createControl.js";
import { ValidationResultEnum, type ItemKey } from "../validation/types.js";
import { canShow, hasLeftovers, readTarget, viewOf, type ElementView, type Focusable } from "./element.js";

type StoredControl = FormControl<ElementKind> | FormArrayControl<ItemKind>;

type Reading = ElementAdapter<ElementSnapshot>;

/** The key of an item, only for a list. */
type KeyArg = [key: ItemKey] | [];

/** A form as the store uses it inside. Each field's types are only known outside. */
interface AnyForm {
  readonly controls: Readonly<Record<string, StoredControl>>;
  adapterOf(field: string): AnyComponentAdapter;
  updateField(field: string, reading: Reading, ...key: KeyArg): this;
  removeElement(field: string, target?: Reading | ItemKey): this;
  markFocused(field: string, ...key: KeyArg): this;
  markBlurred(field: string, ...key: KeyArg): this;
  setControlValue(values: Readonly<Record<string, unknown>>): this;
}

/**
 * Connects one element with its field. A framework calls it when the element mounts, changes or unmounts, and shows
 * what it says. It's always the same object for the same element, and its methods can be passed as they are.
 */
export interface FieldConnection {
  readonly field: string;
  /** The item's key in a list, or the option's value in a radio group. */
  readonly part: ItemKey | undefined;
  /** The control of the element: the one of its item in a list. `undefined` while the item doesn't exist. */
  readonly control: FormControl<ElementKind> | undefined;
  /** The `name`, the `type` and the rules, for the element. */
  readonly attributes: ControlAttributes;
  /** The value that the element has to show. */
  readonly view: ElementView;
  /** The field is touched and invalid, so its error can be shown. */
  readonly isInvalid: boolean;
  /** The element was mounted. */
  readonly attach: (element: unknown) => void;
  /** Like `attach`, for a component without a native element: `target` is what takes the focus. */
  readonly attachTarget: (target: Focusable) => void;
  /** The element, or the target, was unmounted. */
  readonly detach: () => void;
  /** The person changed the element. */
  readonly changed: (element: unknown) => void;
  /** The person chose a value in a component without a native element. */
  readonly setValue: (value: unknown) => void;
  readonly focused: () => void;
  readonly blurred: () => void;
}

/** What is mounted: an element, or the target of a component without one. */
type Mounted = { readonly element: unknown } | { readonly target: Focusable };

/** A connection, and what is mounted in it. */
interface Entry {
  readonly connection: FieldConnection;
  readonly key: KeyArg;
  mounted: Mounted | undefined;
}

/**
 * Holds the current form, so an event always changes the latest one, and the elements that are mounted. It knows
 * nothing about any framework, nor about the DOM: elements are only read with the adapter of their field.
 *
 * A framework package subscribes to it, uses a `FieldConnection` for each element, and calls `sync` after it renders.
 */
export class FormStore<Form extends object> {
  private readonly listeners = new Set<() => void>();
  private readonly entries = new Map<string, Entry>();
  /** Radios that were unmounted, until it's known whether the rest of their group was too. */
  private readonly detachedRadios = new Map<Entry, Reading>();

  constructor(private form: Form) {}

  readonly getForm = (): Form => this.form;

  /** Calls `listener` after each change. Returns the function that stops it. */
  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  /** Replaces the form with the one that `change` returns. */
  readonly update = (change: (form: Form) => Form): void => {
    const next = change(this.form);
    if (next === this.form) return;
    this.form = next;
    this.listeners.forEach((listener) => listener());
  };

  /** The names of the fields, in the order of the config. */
  get names(): readonly string[] {
    return Object.keys(this.anyForm.controls);
  }

  controlOf(field: string): StoredControl {
    return this.anyForm.controls[field] as StoredControl;
  }

  adapterOf(field: string): AnyComponentAdapter {
    return this.anyForm.adapterOf(field);
  }

  /** `part` is the key of an item in a list, or the value of an option in a radio group. */
  connect(field: string, part?: ItemKey): FieldConnection {
    const id = JSON.stringify([field, part]);
    const existing = this.entries.get(id);
    if (existing) return existing.connection;
    const entry = this.createEntry(field, part);
    this.entries.set(id, entry);
    return entry.connection;
  }

  /**
   * Reads every element again, after the framework renders. That is how the form knows that the app disabled one, or
   * changed the options of a select.
   */
  readonly sync = (): void => {
    this.removeDetachedRadios();
    this.readAgain([...this.entries.values()]);
  };

  /** The same for one field, when only its component renders. */
  readonly syncField = (field: string): void => {
    this.readAgain([...this.entries.values()].filter(({ connection }) => connection.field === field));
  };

  private get anyForm(): AnyForm {
    return this.form as unknown as AnyForm;
  }

  private change(change: (form: AnyForm) => AnyForm): void {
    this.update((form) => change(form as unknown as AnyForm) as unknown as Form);
  }

  private createEntry(field: string, part: ItemKey | undefined): Entry {
    const store = this;
    const key: KeyArg = this.controlOf(field) instanceof FormArrayControl && part !== undefined ? [part] : [];
    const mount = (mounted: Mounted) => {
      entry.mounted = mounted;
      this.detachedRadios.delete(entry);
      this.change((form) => readMounted(form, entry, mounted));
    };
    const connection: FieldConnection = {
      field,
      part,
      get control() {
        return controlIn(store.anyForm, field, part);
      },
      get attributes() {
        const { name, kind } = store.controlOf(field);
        return this.control?.attributes ?? createControl({}, { name, kind }).attributes;
      },
      get view() {
        return viewOf(store.controlOf(field).kind, this.control, part);
      },
      get isInvalid() {
        const { control } = this;
        return control?.isTouched === true && control.validationState.result === ValidationResultEnum.Invalid;
      },
      attach: (element) => mount({ element }),
      attachTarget: (target) => mount({ target }),
      detach: () => this.detach(entry),
      changed: (element) => this.change((form) => form.updateField(field, readElement(form.adapterOf(field), element), ...key)),
      setValue: (value) => this.change((form) => withValue(form, entry, value)),
      focused: () => this.change((form) => form.markFocused(field, ...key)),
      blurred: () => this.change((form) => form.markBlurred(field, ...key)),
    };
    const entry: Entry = { connection, key, mounted: undefined };
    return entry;
  }

  private detach(entry: Entry): void {
    const { connection: { field }, key, mounted } = entry;
    if (mounted === undefined) return;
    entry.mounted = undefined;
    const isRadio = "element" in mounted && this.controlOf(field).kind === ElementKind.RadioGroup;
    if (isRadio) this.detachRadio(entry, readElement(this.adapterOf(field), mounted.element));
    else this.change((form) => form.removeElement(field, ...key));
  }

  /** A hidden group is unmounted one radio at a time. Only when all of them leave does the group keep its value. */
  private detachRadio(entry: Entry, reading: Reading): void {
    const { field } = entry.connection;
    this.detachedRadios.set(entry, reading);
    const group = [...this.entries.values()].filter(({ connection }) => connection.field === field);
    if (group.some((radio) => radio.mounted !== undefined)) {
      // `sync` does it after this render. If only a child component rendered, there is no `sync`.
      queueMicrotask(this.removeDetachedRadios);
      return;
    }
    group.forEach((radio) => this.detachedRadios.delete(radio));
    this.change((form) => form.removeElement(field));
  }

  /** The options of the radios that left while others of their group stayed. */
  private readonly removeDetachedRadios = (): void => {
    const detached = [...this.detachedRadios];
    this.detachedRadios.clear();
    this.change((form) =>
      detached.reduce((current, [{ connection }, reading]) => current.removeElement(connection.field, reading), form),
    );
  };

  private readAgain(entries: readonly Entry[]): void {
    this.change((form) =>
      entries.reduce((current, entry) => {
        const { connection: { field, part }, mounted } = entry;
        const control = controlIn(current, field, part);
        // Without a control, the item was removed and its element is about to be unmounted.
        if (mounted === undefined || control === undefined) return current;
        if ("element" in mounted) {
          const adapter = current.adapterOf(field);
          const { snapshot } = readElement(adapter, mounted.element);
          if (hasLeftovers(snapshot, control)) adapter.clear(mounted.element as never);
          else if (!canShow(snapshot, control) && snapshot.disabled === control.isDisabled) return current;
        }
        return readMounted(current, entry, mounted);
      }, form),
    );
  }
}

function controlIn(form: AnyForm, field: string, part: ItemKey | undefined): FormControl<ElementKind> | undefined {
  const control = form.controls[field] as StoredControl;
  if (!(control instanceof FormArrayControl)) return control;
  return control.items.find((item) => item.key === part)?.control as FormControl<ElementKind> | undefined;
}

/** The form after reading what is mounted. A value that the element can't show yet is kept. */
function readMounted(form: AnyForm, { connection: { field, part }, key }: Entry, mounted: Mounted): AnyForm {
  const control = form.controls[field] as StoredControl;
  const own = controlIn(form, field, part);
  if ("target" in mounted) {
    // An item that doesn't exist yet starts empty, as with an element.
    const shown = own ?? createControl({}, { name: control.name, kind: control.kind });
    return form.updateField(field, readTarget(mounted.target, shown), ...key);
  }
  const reading = readElement(form.adapterOf(field), mounted.element);
  const next = form.updateField(field, reading, ...key);
  return own === undefined || canShow(reading.snapshot, own) ? next : next.setControlValue({ [field]: control.controlValue });
}

/** The form with the value that the person chose in a component without a native element. */
function withValue(form: AnyForm, { connection: { field, part }, key, mounted }: Entry, value: unknown): AnyForm {
  const own = controlIn(form, field, part);
  if (own === undefined) return form;
  if (mounted !== undefined && "target" in mounted) {
    // Read as if an element had the new value, so the subscriptions see a single change.
    return form.updateField(field, readTarget(mounted.target, own.setControlValue(value as never)), ...key);
  }
  const control = form.controls[field] as StoredControl;
  if (!(control instanceof FormArrayControl)) return form.setControlValue({ [field]: value });
  const items = control.controlValue.map((item) => (item.key === part ? { key: item.key, controlValue: value } : item));
  return form.setControlValue({ [field]: items });
}
