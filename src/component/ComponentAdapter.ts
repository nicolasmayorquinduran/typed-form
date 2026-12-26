import type { ElementSnapshot, InputSnapshot, SelectSnapshot, TextareaSnapshot } from "../element/snapshots.js";
import type { FieldsetType, InputType, SelectType, SnapshotForType } from "./types.js";

/**
 * What the core needs to know of the component of a field: its kind, which it infers from `tag` and
 * `componentEntries`, and how its element is read and focused.
 *
 * It says nothing about how the component is shown, because each framework does it in its own way: a framework
 * package extends these classes, and adds what it needs. For the elements of a page, `typed-form/dom` has them done.
 *
 * One instance is shared by every form and every item that uses it, so it never keeps an element or a value: it
 * receives them.
 */
export abstract class ComponentAdapter<Entries, Snapshot extends ElementSnapshot, Element> {
  /** Says which class it is, for the types too: TypeScript compares classes by their shape, not by their name. */
  abstract readonly tag: "input" | "textarea" | "select" | "fieldset";

  /** `componentEntries` decides the kind, so it is the same for as long as the form exists. */
  constructor(readonly componentEntries: Entries) {}

  /** The state of the element right now. In a fieldset, of one of its elements. */
  abstract read(element: Element): Snapshot;

  abstract focus(element: Element, options?: FocusOptions): void;

  abstract blur(element: Element): void;

  /** Empties an input, in the cases where setting its value isn't enough: chosen files, and text that isn't a number. */
  clear(_element: Element): void {}
}

/** A field with one `<input>`, or with a component that works like one. */
export abstract class InputComponentAdapter<Type extends InputType, Element> extends ComponentAdapter<
  { readonly type: Type },
  InputSnapshot,
  Element
> {
  readonly tag = "input";
}

export abstract class TextareaComponentAdapter<Element> extends ComponentAdapter<
  object,
  TextareaSnapshot,
  Element
> {
  readonly tag = "textarea";

  constructor(componentEntries: object = {}) {
    super(componentEntries);
  }
}

/**
 * A field with one `<select>`. Its `type` is the browser's, and not `multiple: true`, because inside a config
 * TypeScript would infer `boolean` for it.
 */
export abstract class SelectComponentAdapter<Type extends SelectType, Element> extends ComponentAdapter<
  { readonly type: Type },
  SelectSnapshot,
  Element
> {
  readonly tag = "select";
}

/**
 * A field with several elements of the same `type`. Its control is a `FormArrayControl`, except with
 * `type: "radio"`: a group of radios has a single value.
 */
export abstract class FieldsetComponentAdapter<Type extends FieldsetType, Element> extends ComponentAdapter<
  { readonly type: Type },
  SnapshotForType<Type>,
  Element
> {
  readonly tag = "fieldset";
}

/** Any adapter, whatever its framework. `never` because only its own framework knows what its methods take. */
export type AnyComponentAdapter =
  | InputComponentAdapter<InputType, never>
  | TextareaComponentAdapter<never>
  | SelectComponentAdapter<SelectType, never>
  | FieldsetComponentAdapter<FieldsetType, never>;
