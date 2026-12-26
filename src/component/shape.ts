import { ElementAdapter } from "../element/adapter.js";
import type { ElementSnapshot } from "../element/snapshots.js";
import { ElementKind } from "../element/types.js";
import { UnsupportedTypeError } from "../errors.js";
import type { AnyComponentAdapter } from "./ComponentAdapter.js";
import { kindByType, type FieldsetType, type KindForType } from "./types.js";

/** What the core needs to know of a field: its kind, whether it is a list, the element that it reads, and its adapter. */
export interface FieldShape {
  readonly kind: ElementKind;
  readonly array: boolean;
  readonly element: unknown;
  /** For the framework package, which knows what else its adapters have. */
  readonly adapter: unknown;
}

interface Shape<Kind extends ElementKind, IsArray extends boolean, Element, Adapter> {
  readonly kind: Kind;
  readonly array: IsArray;
  readonly element: Element;
  readonly adapter: Adapter;
}

/** The shape of a field, inferred from its adapter. `shapeOf` does the same at runtime. */
export type ShapeOf<Adapter> = Adapter extends {
  readonly tag: infer Tag;
  readonly componentEntries: infer Entries;
  read(element: infer Element): unknown;
}
  ? Tag extends "textarea"
    ? Shape<ElementKind.Textarea, false, Element, Adapter>
    : Entries extends { readonly type: infer Type extends FieldsetType }
      ? Shape<KindForType<Type>, Tag extends "fieldset" ? (Type extends "radio" ? false : true) : false, Element, Adapter>
      : never
  : never;

/** What the kinds of each tag start with. A fieldset takes any kind. */
const kindPrefixes = { input: "input:", select: "select", fieldset: "" } as const;

/** The kind of an adapter's field, and whether it is a list. */
export function shapeOf(adapter: AnyComponentAdapter): Pick<FieldShape, "kind" | "array"> {
  if (adapter.tag === "textarea") return { kind: ElementKind.Textarea, array: false };
  const { tag, componentEntries: { type } } = adapter;
  const kind: ElementKind | undefined = kindByType[type];
  // The types already prevent it, but not in an app without TypeScript.
  if (!kind?.startsWith(kindPrefixes[tag])) throw new UnsupportedTypeError(tag, type);
  return { kind, array: tag === "fieldset" && kind !== ElementKind.RadioGroup };
}

/** Reads an element with the adapter of its field: a snapshot, and a handle that reaches that element. */
export function readElement(adapter: AnyComponentAdapter, element: unknown): ElementAdapter<ElementSnapshot> {
  // `ShapeOf` already checked that the element is the one that this adapter takes.
  const target = element as never;
  return new ElementAdapter<ElementSnapshot>(adapter.read(target), {
    focus: (options) => adapter.focus(target, options),
    blur: () => adapter.blur(target),
  });
}
