import { Command, ICommandExecutionContext, ICommandData } from "../UndoRedo";
import { IBossAbility } from "../Models";
import { BossAttackMap } from "../Maps/index";


export class ChangeBossAttackCommand extends Command {
  private prevDatas: string;

  /**
   * @param replace the attack becomes exactly bossAbility. Without it bossAbility is merged
   * into the attack, which cannot drop a key (pinned, color...) bossAbility does not have.
   */
  constructor(
    private id: string,
    private bossAbility: IBossAbility,
    private updateAllWithSameName: boolean,
    private replace: boolean = false) {
    super();
  }

  serialize(): ICommandData {
    return {
      name: "changeBossAttack",
      params: {
        id: this.id,
        attack: this.bossAbility,
        updateAllWithSameName: this.updateAllWithSameName,
        ...(this.replace ? { replace: true } : {})
      }
    };
  }

  reverse(context: ICommandExecutionContext): void {
    const prevDatas = JSON.parse(this.prevDatas) as { id: string, attack: IBossAbility }[];

    // restore exactly the attacks execute changed: looking them up by name again
    // would use the name after the change and can pick a different set
    const bossAttackMaps: BossAttackMap[] = [];
    prevDatas.forEach((prev) => {
      const it = context.holders.bossAttacks.get(prev.id);
      if (it) {
        it.restoreAttack(prev.attack);
        bossAttackMaps.push(it);
      }
    });

    if (!bossAttackMaps.length) {
      return;
    }

    context.holders.bossAttacks.update(bossAttackMaps);
    context.update({ updateBossAttacks: [this.id], updateBossTargets: true, updateIntersectedWithBossAttackAtDate: bossAttackMaps[0].start  });
  }

  execute(context: ICommandExecutionContext): void {
    const prevData = context.holders.bossAttacks.get(this.id);
    const bossAttackMaps = this.updateAllWithSameName ? context.holders.bossAttacks.getByName(prevData.attack.name) : [prevData];
    this.prevDatas = JSON.stringify(bossAttackMaps.filter(v => !!v).map(v => {
      return { id: v.id, attack: v.attack };
    }));

    bossAttackMaps.forEach((it) => {
      if (it) {
        if (it.id === this.id) {
          if (this.replace) {
            it.restoreAttack(JSON.parse(JSON.stringify(this.bossAbility)));
          } else {
            it.applyData({ attack: this.bossAbility });
          }
        }
        else {
          it.applyData({
            attack: {
              ...this.bossAbility,
              // who is not healed before it is told for each attack, not for its name
              notHealed: it.attack.notHealed,
              fflogsAttackSource: it.attack.fflogsAttackSource,
              fflogsData: it.attack.fflogsData,
              offset: it.attack.offset
            }
          });
        }

        context.addTags(this.bossAbility.tags);
        context.addSources(this.bossAbility.source);
      }
    });

    context.holders.bossAttacks.update(bossAttackMaps);
    context.update({ updateBossAttacks: [this.id], updateBossTargets: true, updateIntersectedWithBossAttackAtDate: bossAttackMaps[0].start });
  }
}
