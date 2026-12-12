import { AttackSequence } from "../AttackSequences";
import { Command, ICommandExecutionContext, ICommandData } from "../UndoRedo";

/**
 * Adds, changes or removes a sequence of the plan: the sequences are stored with the plan, the
 * same for everyone who follows it. `value` is what the sequence of the id becomes, null when
 * it is removed; `prev` is what the client that made the command had under the id.
 */
export class SetSequenceCommand extends Command {
  // the sequence execute replaced: prev is what the client that made the command had
  private replaced: { value: AttackSequence | null } = null;

  constructor(
    private id: string,
    private prev: AttackSequence | null,
    private value: AttackSequence | null
  ) {
    super();
  }

  serialize(): ICommandData {
    return {
      name: "setSequence",
      params: { id: this.id, prev: this.prev, value: this.value },
    };
  }

  reverse(context: ICommandExecutionContext): void {
    this.put(context, this.replaced ? this.replaced.value : this.prev);
  }

  execute(context: ICommandExecutionContext): void {
    this.replaced = { value: context.holders.sequences.find((s) => s.id === this.id) || null };
    this.put(context, this.value);
  }

  /** The others stay as they are and where they are; a new one goes to the end. */
  private put(context: ICommandExecutionContext, sequence: AttackSequence | null): void {
    const list = context.holders.sequences;
    const at = list.findIndex((s) => s.id === this.id);
    if (!sequence) {
      context.holders.sequences = list.filter((s) => s.id !== this.id);
    } else if (at < 0) {
      context.holders.sequences = [...list, sequence];
    } else {
      context.holders.sequences = list.map((s, i) => (i === at ? sequence : s));
    }
  }
}
