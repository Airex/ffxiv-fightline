# Glossary

One word for each concept of Fight Time Line, so the code, the help pages
(`FightTimeLine/ClientApp/src/assets/docs`), the UI strings (`src/assets/i18n`) and their
translations say the same thing. When you write UI text, help or a translation, use the word in
**Say**; don't use the words in **Avoid** for that concept. Code keeps its existing names
(**In code**), which are older than some of the words below.

## Words

| Concept | Say | In code | Avoid |
| --- | --- | --- | --- |
| A planned encounter in FTL: boss attacks, party and ability uses on a timeline, saved with its own link | **plan** | `fight` (`IFight`, `fightId`, `FightTimeLineController`) | fight (for the plan), sheet, timeline (for the plan) |
| The encounter in the game, or one attempt of it in an FFLogs report | **fight**; one attempt is a **pull** | FFLogs `Fight` | encounter, try |
| One attack of the boss, at one time on the boss row | **boss attack** (or **attack** where the boss is clear) | `IBossAbility`, `BossAttackMap`, `bossAttacks` | boss ability, mechanic, skill, cast |
| One time a boss attack deals damage to a player; an attack can hit several times in the same second | **hit** | FFLogs damage event; `hits` in `fflogsData` | tick (DoTs only) |
| Who a boss attack hits: everyone, the players picked, or the players picked sharing it | **Hits**: **raidwide**, **targeted**, **stack** | `HitPattern`, `hitPattern`, `hitTargets` | AoE, share damage, spread (these are old tags or other mechanics) |
| A free label on a boss attack, for filtering | **tag** | `tags` | category, type |
| The jobs of the plan, one row each | **party**; a member is a **job**, or a **player** when it is about who is hit or dies | `holders.jobs`, `JobMap` | group, raid, class (a job is not a class) |
| Tank, healer or DPS | **role** | `Role` | job (for the role) |
| Something a job can use, its own or a role action | **ability** | `IAbility`, `AbilityMap`, `holders.abilities` | skill, action, spell, cooldown (for the ability) |
| One placement of an ability on the timeline | **use** | `AbilityUsageMap`, `itemUsages` | usage, cast, cooldown (for the placement) |
| The time before an ability can be used again | **recast**; with **charges** when it has several | `cooldown`, `charges` | cooldown (in UI text), CD |
| An ability that lowers damage taken: mitigation, a shield or more max HP | **defensive** | `defs`, `DefsCalc*`, `AbilityType.*Defense` | mit, cooldown |
| The share of damage a defensive takes off | **mitigation** | `mitigation` (0–1) | damage reduction, DR, reduction |
| Damage absorbed before HP is lost | **shield** | `shield`, `absorb` | barrier (except when quoting a game tooltip), bubble |
| What an ability puts on a player or the boss, for a time | **status**; what it does is an **effect** | `IAbilityStatus`, `IAbilityEffect` | buff (except "damage buff"), aura |
| An ability usable only for a while after another one, such as Divine Caress after Temperance | **follow-up**; the other one is its **parent** | `IFollowUp`, `followUp` | combo, proc |
| A marked part of the fight: downtime, an intermission, adds | **phase** | `downtime` (`IDowntime`, `DowntimeMap`, `holders.downtimes`) | downtime (for the band), segment |
| The time the boss cannot be attacked, one kind of phase | **downtime**; an attack in it is **untargetable** | `untargetable` | — |
| The player the boss attacks, a tank | **the boss's target** | `bossTarget`, `@target` | aggro, MT (as a word for it) |
| A saved set of boss attacks and phases of a fight, to start plans from | **boss template** | `IBoss`, `boss`, `serializeBoss(true)` | preset, boss plan |
| A saved filter and view | **preset** | `presets` | template |
| A named set of the attacks of one boss, kept on the site apart from any plan, to offer where an attack is added | **attack catalog** (or **catalog**) | `IAttackCatalog`, `AttackCatalogEntity` | library, template (a boss template has times, a catalog has none) |
| The list of the plan's attacks, each once, to add again: in the side panel, from Tools | **attack palette**; the strip above the boss row is **attack chips**, the tool that adds is **Stamp** | `AttackPaletteComponent`, `AttackStripComponent`, `StampTool` | toolbox, quick bar |
| A named run of boss attacks with the time between them, placed as one unit; kept with the plan, carried by a catalog | **sequence** | `AttackSequence`, `holders.sequences`, `SetSequenceCommand` | combo, pattern, block, macro, phase (a phase is a marked part of the fight) |
| Adding attacks again later in the fight, keeping the time between them | **repeat** | `AttackRepeat.ts`, `RepeatRule` | loop, clone, duplicate (Duplicate is one copy at the same time, in tables) |
| A problem the plan finds, listed behind the red ⚠ button | **warning**; a player who doesn't survive a hit is a **death** | `Warning`, `Warnings` | error, alert |
| The level the party plays at | **fight level** | `fightLevel` | sync level, ilvl |
| Defensives FTL adds until every hit leaves each player above the HP set, from Tools in the toolbar or a table's top bar | **auto-plan**; what it adds are **auto-planned** uses | `autoPlan` (`Survival/AutoPlan.ts`), `AUTO_PLAN_SETTING` | auto-mit, optimizer, solver |
| A setting kept with the plan and shared when planning together | **plan setting**, under **Calculation** | `Holders` fields, `SetPlanSettingCommand` | option (for these) |
| How the plan is shown, for this browser | **View** option; what is shown is the **Filter** | `IView`, `IFilter` | setting (for these) |

## In other languages

The translations of the main words as the UI uses them. Use these in help pages and new strings.

| Say | de | fr | ja | cn |
| --- | --- | --- | --- | --- |
| plan | Plan | Plan | プラン | 方案 |
| boss attack | Boss-Angriff | Attaque du boss | ボスの攻撃 | BOSS技能 |
| ability | Fähigkeit | Capacité | アビリティ | 技能 |
| job | Job | Job | ジョブ | 职业 |
| party | Party | Groupe | パーティー | 小队 |
| phase | Phase | Phase | フェーズ | 阶段 |
| mitigation | Mitigation | Atténuation | 軽減 | 减伤 |
| shield | Schild | Bouclier | バリア | 护盾 |
| recast | Wiederverwendung | Temps de recharge | リキャスト | 复唱 |
| raidwide / targeted / stack | Ganze Gruppe / Gezielt / Sammeln | Toute l’équipe / Ciblée / Package | 全体攻撃 / 指定対象 / 頭割り | 全体攻击 / 指定目标 / 分摊 |
| the boss's target | Ziel des Bosses | Cible du boss | ボスのターゲット | BOSS的目标 |
| boss template | Boss-Vorlage | Modèle de boss | ボステンプレート | 副本模板 |
| preset | Voreinstellung | Préréglage | プリセット | 预设 |
| attack catalog | Angriffskatalog | Catalogue d’attaques | 攻撃カタログ | BOSS技能库 |
| attack palette / attack chips / Stamp | Angriffspalette / Angriffs-Chips / Stempeln | Palette d’attaques / Pastilles d’attaques / Tampon | 攻撃パレット / 攻撃チップ / スタンプ | BOSS技能面板 / BOSS技能标签 / 图章 |
| sequence | Sequenz | Séquence | シーケンス | 序列 |
| repeat | Wiederholen | Répéter | 繰り返す | 重复 |
| warning | Warnung | Avertissement | 警告 | 警告 |
| fight level | Kampfstufe | Niveau du combat | 戦闘レベル | 战斗等级 |
| auto-plan | Auto-Plan | Plan auto | 自動プラン | 自动规划 |

Ability and job names come from the job data (`translation` in `src/Jobs/FFXIV/*.ts`), never
from memory: the official job guides of each language are the source.

In Chinese, write **BOSS** in capitals, as the rest of the UI does.
