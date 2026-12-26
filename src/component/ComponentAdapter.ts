import type { ElementSnapshot, InputSnapshot, SelectSnapshot, TextareaSnapshot } from "../element/snapshots.js";
import type { FieldsetType, InputType, SelectType, SnapshotForType } from "./types.js";

/**
 * Everything a framework does with the component of a field: it renders it, reads its element and focuses it.
 * The core infers the field's kind from `tag` and `componentEntries`.
 *
 * A framework package extends the class of each tag once, with `read`, `focus` and `blur`. An app extends the
 * framework's classes and only writes `render`.
 *
 * One instance is shared by every form and every item that uses it, so it never keeps an element or a value: it
 * receives them.
 *
 * - `Element`: what the framework reads, for example `HTMLInputElement`.
 * - `Context`: what the framework gives to `render`.
 * - `Output`: what `render` returns, for example `ReactNode`.
 */
export abstract class ComponentAdapter<Entries, Snapshot extends ElementSnapshot, Element, Context, Output> {
  /** Says which class it is, for the types too: TypeScript compares classes by their shape, not by their name. */
  abstract readonly tag: "input" | "textarea" | "select" | "fieldset";

  /** `componentEntries` decides the kind, so it is the same for as long as the form exists. */
  constructor(readonly componentEntries: Entries) {}

  abstract render(context: Context): Output;

  /** The state of the element right now. In a fieldset, of one of its elements. */
  abstract read(element: Element): Snapshot;

  abstract focus(element: Element, options?: FocusOptions): void;

  abstract blur(element: Element): void;
}

/** A field with one `<input>`, or with a component that works like one. */
export abstract class InputComponentAdapter<Type extends InputType, Element, Context, Output> extends ComponentAdapter<
  { readonly type: Type },
  InputSnapshot,
  Element,
  Context,
  Output
> {
  readonly tag = "input";
}

export abstract class TextareaComponentAdapter<Element, Context, Output> extends ComponentAdapter<
  object,
  TextareaSnapshot,
  Element,
  Context,
  Output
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
export abstract class SelectComponentAdapter<Type extends SelectType, Element, Context, Output> extends ComponentAdapter<
  { readonly type: Type },
  SelectSnapshot,
  Element,
  Context,
  Output
> {
  readonly tag = "select";
}

/**
 * A field with several elements of the same `type`. Its control is a `FormArrayControl`, except with
 * `type: "radio"`: a group of radios has a single value.
 */
export abstract class FieldsetComponentAdapter<Type extends FieldsetType, Element, Context, Output> extends ComponentAdapter<
  { readonly type: Type },
  SnapshotForType<Type>,
  Element,
  Context,
  Output
> {
  readonly tag = "fieldset";
}

/** Any adapter, whatever its framework. `never` because only its own framework knows what its methods take. */
export type AnyComponentAdapter =
  | InputComponentAdapter<InputType, never, never, unknown>
  | TextareaComponentAdapter<never, never, unknown>
  | SelectComponentAdapter<SelectType, never, never, unknown>
  | FieldsetComponentAdapter<FieldsetType, never, never, unknown>;
