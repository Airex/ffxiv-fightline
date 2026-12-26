import { Extension } from "@tiptap/core";
import type { Node as TextNode } from "@tiptap/pm/model";
import { Plugin, PluginKey } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";
import { abilityKey } from "../../core/Rotation/notes";
import { abilityImage } from "../planNotes/abilityImage";

/** A run of bold text that is the name of an ability: where it starts, and the ability's icon. */
export interface NamedAbility {
  pos: number;
  icon: string;
}

/** The abilities named in bold in a text: a run of bold text in one line whose whole text is a name. */
export function namedAbilities(doc: TextNode, icons: ReadonlyMap<string, string>): NamedAbility[] {
  const found: NamedAbility[] = [];
  doc.descendants((block, start) => {
    if (!block.isTextblock) {
      return true;
    }
    let run = { pos: -1, text: "" };
    const close = () => {
      const icon = run.text ? icons.get(abilityKey(run.text)) : undefined;
      if (icon) {
        found.push({ pos: run.pos, icon });
      }
      run = { pos: -1, text: "" };
    };
    block.forEach((node, offset) => {
      if (node.isText && node.marks.some((mark) => mark.type.name === "bold")) {
        // (the block's own start is a place before its text)
        run = { pos: run.text ? run.pos : start + 1 + offset, text: run.text + node.text };
      } else {
        close();
      }
    });
    close();
    return false;
  });
  return found;
}

/**
 * Shows the icon of an ability before its name where the name is written in bold, as the drawn
 * notes have it. It only shows: the text and its Markdown stay as they are.
 */
export const AbilityIcons = Extension.create<{ icons: ReadonlyMap<string, string> }>({
  name: "abilityIcons",
  addOptions: () => ({ icons: new Map() }),
  addProseMirrorPlugins() {
    const { icons } = this.options;
    const key = new PluginKey<DecorationSet>("abilityIcons");
    const drawn = (doc: TextNode) =>
      DecorationSet.create(doc, namedAbilities(doc, icons).map(({ pos, icon }) =>
        Decoration.widget(pos, () => abilityImage(icon), { side: -1, marks: [], key: icon })
      ));
    return [
      new Plugin<DecorationSet>({
        key,
        state: {
          init: (_, state) => drawn(state.doc),
          apply: (change, before) => (change.docChanged ? drawn(change.doc) : before),
        },
        props: { decorations: (state) => key.getState(state) },
      }),
    ];
  },
});
