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
| A use whose effect the player ends before its full time, by letting go of it, setting it off early, leaving it or using another ability; its recast stays | the use is **ended by hand**; the setting is **Ends after** | `endsAfter` (`SettingsEnum`, `AbilityUsageMap`), `setEndsAfter`, View `endedByHandMark` | shortened, trimmed, cut (a checkpoint cuts a bar), resize, duration override |
| The time before an ability can be used again | **recast**; with **charges** when it has several | `cooldown`, `charges` | cooldown (in UI text), CD |
| An ability that lowers damage taken: mitigation, a shield or more max HP | **defensive** | `defs`, `DefsCalc*`, `AbilityType.*Defense` | mit, cooldown |
| The share of damage a defensive takes off | **mitigation** | `mitigation` (0–1) | damage reduction, DR, reduction |
| Damage absorbed before HP is lost | **shield** | `shield`, `absorb` | barrier (except when quoting a game tooltip), bubble |
| What an ability puts on a player or the boss, for a time | **status**; what it does is an **effect** | `IAbilityStatus`, `IAbilityEffect` | buff (except "damage buff"), aura |
| An ability usable only for a while after another one, such as Divine Caress after Temperance | **follow-up**; the other one is its **parent** | `IFollowUp`, `followUp` | combo, proc |
| A marked part of the fight: downtime, an intermission, adds | **phase** | `downtime` (`IDowntime`, `DowntimeMap`, `holders.downtimes`) | downtime (for the band), segment |
| The moment a fight restarts from, set at the end of a phase: recasts are reset, statuses end, everyone is at full HP, and the clock starts again; only Medicine keeps its recast | **checkpoint**; the two sides of one are **parts** of the fight ("the part before the checkpoint") | `checkpoint` (`IDowntimeSerializeData`), `core/Checkpoints.ts`, View `checkpointClock` | save point, reset, door boss (for the moment), split; phase (a phase is a marked band), half, segment (for a part) |
| The option of a table in time order that shows one phase of the plan in place of all of it; what it picks besides a phase is everything, or what is in no phase | **Phase** (the option); **Whole fight**, **Outside phases** | `PHASE_OPTION` (`ph` in the link), `core/TablePhase.ts`, `byPhase` | phase filter, segment |
| The time the boss cannot be attacked, one kind of phase | **downtime**; an attack in it is **untargetable** | `untargetable` | — |
| The player the boss attacks, a tank | **the boss's target** | `bossTarget`, `@target` | aggro, MT (as a word for it) |
| A saved set of boss attacks and phases of a fight, to start plans from | **boss template** | `IBoss`, `boss`, `serializeBoss(true)` | preset, boss plan |
| A saved filter and view | **preset** | `presets` | template |
| A named set of the attacks of one boss, kept on the site apart from any plan, to offer where an attack is added | **attack catalog** (or **catalog**) | `IAttackCatalog`, `AttackCatalogEntity` | library, template (a boss template has times, a catalog has none) |
| The list of the plan's attacks, each once, to add again: in the side panel, from Tools | **attack palette**; the strip above the boss row is **attack chips**, the tool that adds is **Stamp** | `AttackPaletteComponent`, `AttackStripComponent`, `StampTool` | toolbox, quick bar |
| A named run of boss attacks with the time between them, placed as one unit; kept with the plan, carried by a catalog | **sequence** | `AttackSequence`, `holders.sequences`, `SetSequenceCommand` | combo, pattern, block, macro, phase (a phase is a marked part of the fight) |
| Adding attacks again later in the fight, keeping the time between them | **repeat** | `AttackRepeat.ts`, `RepeatRule` | loop, clone, duplicate (Duplicate is one copy at the same time, in tables) |
| Giving a player of the plan another job: the player and what refers to them stay | **Change job** | `PartyEditor.changeJob`, `core/JobChange.ts`, `ChangeJobDialogComponent` | swap (a tank swap is Provoke), convert, migrate, replace (Replace party) |
| The ability of the other job that stands for one when a job is changed | its **counterpart** | `counterpart` (`IAbility`, its named groups), `counterpartsOf` (`core/JobChange.ts`) | equivalent, mapping, match |
| What becomes of a use when a job is changed: it goes to the counterpart at the same time, or it cannot be placed there and goes | the use is **carried**; it **does not fit** and is **left out** | `carryUses`, `CarriedUses` (`core/JobChange.ts`) | mapped, moved (a moved use has another time), converted, lost |
| A row of the party that stands for any job of a role or a kind of healer, for a plan written before the party is known | **role slot** (or **slot** where it is clear) | `slot` (`IJob`), `SLOTS`, `buildSlots` (`Jobs/FFXIV/slots.ts`), `getSlots` | placeholder, generic job, dummy, wildcard |
| An ability of a role slot that stands for each job's ability of one counterpart group | **stand-in** | `standIn` (`IAbility`), `STAND_INS` | generic ability, placeholder ability |
| The real ability whose numbers a stand-in has: the weakest of its kind at the fight level | a stand-in is **counted as** it | `standIn.countedAs`, `weakestFirst` | simulated as, assumed |
| A problem the plan finds, listed behind the red ⚠ button | **warning**; a player who doesn't survive a hit is a **death** | `Warning`, `Warnings` | error, alert |
| The level the party plays at | **fight level** | `fightLevel` | sync level, ilvl |
| Defensives FTL adds until every hit leaves each player above the HP set, from Tools in the toolbar or a table's top bar | **auto-plan**; what it adds are **auto-planned** uses | `autoPlan` (`Survival/AutoPlan.ts`), `AUTO_PLAN_SETTING` | auto-mit, optimizer, solver |
| A table of one player's uses in time order, each with the boss attacks it is for, to save as a picture | **cheat sheet** | `CheatSheetTemplate` | macro, callout sheet |
| Every pull of a boss in an FFLogs report against the plan: how often each planned use was on time, late, early or missed, and the attacks players died to; kept apart from the plan, never saved | **report statistics** | `ReportStats` (`core/ReportStats.ts`), `ReportStatsTemplate`, View `reportStats` | report analysis, pull stats, summary |
| A pull that had a player of a planned use's job, and made the use, or lasted until it and the on-time window after it without skipping that part of the fight: only such pulls count for the use | the pull **reached** the use | `reachedUse`, `isSkipped`, `UseStats.reached` | covered, relevant |
| How a planned use went when the pull has no use for it because it never got there: it ended before, or skipped that part of the fight | **Not reached** | `"notReached"` of `UseStatus` | missed (that is a use the pull got to and did not make), skipped (for the use) |
| A pull whose times were moved onto the plan's timeline by the boss's casts before the two are compared; the switch is **Follow the boss's timeline** | the pull is **aligned** | `alignPull` (`core/PullAlignment.ts`), `PullAlignment`, `pullAlign` | synced (FFLogs sync is the rules of a boss template), normalized |
| A part of an aligned pull that has one offset against the plan, and that offset | **stretch**; its **shift**, by which the pull is **ahead** of the plan (earlier) or **behind** it (later) | `PullStretch`, `shift` (pull minus plan: below 0 is ahead) | phase, segment (for the stretch); drift (Cooldown use's word for a use too late), delay (for the shift); early, late (those are uses) |
| A copy of a whole saved plan kept on the server under a name, which its owner can restore in place of the plan; the one kept by itself before a restore is an **automatic version** | **version** (a **named version**); putting one in place of the plan is **Restore**; what differs between two is the **version differences** | `PlanVersionEntity`, `IPlanVersion` (`core/PlanVersions.ts`), `PlanRestorer`, `diffPlans` (`core/PlanVersionDiff.ts`), View `versionDiff` | snapshot, backup, revision, history, checkpoint (a moment the fight restarts from), copy (Save as copy makes another plan) |
| The owner's switch of a saved plan: whether everyone who opens it can change it, or only the owner and the accounts named | **Who can change this plan**: **Anyone with the link** or **Only editors**; set under **Share** in the menu | `EditorsOnly` (server), `editorsOnly` in `IPlanAccess` (`core/PlanAccess.ts`) | permission, access rights, public, private (for the plan) |
| The account that saved the plan, and an account the owner lets change it | **owner**; **editor** | `PlanRole`, `IPlanEditor`; the owner is `userName` of `IFight` | author, creator, collaborator, member, contributor |
| A plan the user can open and follow live but not change | **view-only** | `viewOnly` (`PlanHistory`, `pages/fightline/planAccess.ts`), side panel mode `"view"` | locked, private, read-only |
| A link of the owner's that makes whoever opens it signed in an editor, for 24 hours | **invite link**; ending one early is **Revoke**, and an editor who gives the plan up uses **Leave** | `IPlanInvite`, `#invite=` in the address | invitation code, share link (Copy link copies the plan's link) |
| The copy of a saved plan everyone can open under a link of its own and nobody can change, without the players' names; its owner makes it, puts the plan as it is now in its place, and takes it back | **published plan** (its owner's **published copy**); **Publish**, **Update the published copy**, **Unpublish** | `PublishedPlan`, `publishedCopy` (`core/Gallery.ts`), `published` (`IFight`), `PublishedPlanEntity` | community plan, share (Share is about editors), public plan (for the plan), post, upload, version (a version is kept for the owner) |
| The free text of a plan, one page for its strategy and assumptions: everyone who opens the plan reads it, who can change the plan writes it | the plan's **notes**, always plural | `note` (`Holders`, `IFightSerializeData`), `SetPlanNoteCommand`, `components/planNotes`, `PlanNotesService` | description (an attack and a published plan have one), comment (a phase has one), note (one use has one, `settings.note`), readme, memo |
| The page that lists the published plans, with the tabs All, Bookmarked and Mine | **Published plans** | gallery: `/gallery`, `GalleryComponent`, `GalleryQuery` | gallery (in UI text), library, community |
| What a signed-in user marks a published plan or a published rotation with: that it is good, counted for all to see, or to find it again, for themselves | **like**; **bookmark** | `likePlan`, `bookmarkPlan`; `like`, `bookmark` of the rotation gallery service | vote, rating, star, favourite |
| Telling the moderators that a published plan or a published rotation should not be there | **Report this plan**, **Report this rotation**, only as a verb: a report is FFLogs' | complaint: `sendComplaint`; `complain` of the rotation gallery service | report (as a noun), flag |
| An administrator of the site, where published plans and published rotations are unpublished with a reason their owner sees | **moderator** | `canRemove` and not `mine`, `removed` (`PublishedPlan`) | admin (in UI text) |
| A setting kept with the plan and shared when planning together | **plan setting**, under **Calculation** | `Holders` fields, `SetPlanSettingCommand` | option (for these) |
| The order a job uses its abilities in to deal damage, built on its own page apart from plans | **rotation**; the page is the **rotation planner** | `RotationDoc`, `src/core/Rotation`, `pages/rotation` | priority list, sequence (a sequence is boss attacks), plan (a plan is a fight) |
| The part of a rotation played once from the pull, and the part played again to the end of the fight | **opener**, **loop**; one time through the loop is a **pass** | `steps`, `loopStart`, `pass` | cycle, burst (a burst is the time party buffs are up), repeat (Repeat adds boss attacks again) |
| A PNG of a rotation's opener, made in the browser from the rotation as it is played: its abilities in order, what is used before the pull with its seconds, and how long the job's own statuses that raise damage or speed last | **opener image** | `openerChart` (`pages/rotation/image`), `RotationImageDialogComponent` | chart (The Balance's are charts), screenshot, export (Export saves the rotation as a file) |
| The copy of a rotation everyone can open on a page of its own and nobody can change, without the link of its gear set; its owner makes it, puts the rotation as it is now in its place, and takes it back | **published rotation** (its owner's **published copy**); **Publish**, **Update the published copy**, **Unpublish** | `PublishedRotation`, `publishedRotationCopy` (`core/RotationGallery.ts`), `PublishedRotationEntity`, `published` (`SavedRotation`: the mark in the browser's list) | community rotation, shared rotation (a link shares), upload, post |
| The page that lists the published rotations, with the tabs All, Bookmarked and Mine, as rows or as cards | **Published rotations** | rotation gallery: `/rotations`, `RotationGalleryComponent`, `api/rotations` | gallery (in UI text), library, community |
| The page of one published rotation, to look at: its opener and loop in order, where its damage comes from and what it was made with. **Open in the planner** leads from it to the planner | no name in UI text: its heading is the rotation's title. On a phone its opener is shown as **Rows** (icons that wrap) or on **One line** (with the lines of its statuses) | `PublishedRotationPageComponent` (`pages/publishedRotationPage`), `/rotations/<id>`; the planner opens the same one at `/rotation#p=<id>`; `openerView` (`"rows"`, `"line"`), `OpenerChartOptions.tight` | view (View is the options), timeline (a plan's), track (the planner's), opener image (that is the PNG), chart (for One line: The Balance's are charts) |
| The line of icons a published rotation is shown with: its first abilities, GCDs on the line, oGCDs raised between them | no name in UI text (help pages describe it) | **rail**: `rotation-rail`, `RotationPreview`, `railLayout` | chart (The Balance's are charts), timeline (a plan's), track (the planner's), opener image (that is the PNG) |
| One ability at one place of a rotation | **step** in code and specs; in UI text it is the **ability** | `RotationStep`, `PlacedStep` | use (a use is on a plan's timeline) |
| The text about a rotation, written in the planner and kept with it: why it goes this way and what to mind. Its page shows it once the rotation is published | the rotation's **notes**, always plural | `RotationDoc.notes`, `setNotes`, `components/notesEditor`, `RotationNotesDialogComponent` | description (a published rotation has one), guide, article, comment |
| What the author of a rotation says about using one ability at its place in it; its page numbers them | the ability's **note**, singular; on the page and in View **Ability notes** or **Notes on abilities** | `RotationStep.n`, `setStepNote`, `abilityNotes` (`core/Rotation/notes.ts`) | comment, tip |
| The recast weaponskills and spells share, 2.5 s before speed | **GCD**; an ability used between two is **woven** (a **weave**) and is an **oGCD** | `gcd`, `GCD_GROUP`, `weaves` | global cooldown in UI text (players write GCD), clip |
| What the tooltip of an ability says it deals, and the same with every buff counted in | **potency**; a second of it is **potency a second** | `potency`, `pps` | power, damage (damage is the estimate in numbers) |
| The damage the rotation planner works out from potency and stats | **DPS**, always called an **estimate** | `dps`, `damage` | real DPS, rDPS, aDPS (those are FFLogs') |
| What a job fills and spends, shown as a bar in the game | **gauge**; MP is listed with the gauges | `ResourceDef`, `res` | resource |
| The drink that raises the main stat for 30 s | **potion** | `POTION`, `RawPotion`; the plan's ability is "Medicine" | tincture, pot |
| A buff another player gives that raises damage, or one the user defines, on the rotation's track | **party buff**; one the user defines is **a buff of your own** | `PartyBuffSetting`, `CustomBuff`, `PARTY_BUFFS` | raid buff (in UI text), aura |
| The 5% main stat of a full party | **party bonus** | `partyBonus` | — |
| A set of gear with its stats, food counted in, from xivgear.app, which a player's stats can be taken from; a list of them there is a **sheet** | **gear set** (or **set** where it is clear) | `GearSource` (which one), `GearSet` (with its stats), `GearPickerComponent` | build, loadout |
| The gear set the community takes for the best of a job now | **best in slot** (**BiS**) | `bisPage` | optimal gear, meta set |
| The time an ability keeps the next one from starting | **animation lock** | `lock` | — |
| A step's time from an FFLogs log: the step waits until then, and plays as early as it can once the hold is released | **hold**; the step is **held**, **Release hold** takes it away | `RotationStep.t`, `releaseHold`, `releaseHolds` | lock (the animation lock), pin (the pin is how the track shows a hold), delay |
| Making an existing rotation better by small changes, and writing the rest of one | **Improve**, **Fill**, both under **Optimize** | `improve`, `fill` (`optimize.ts`) | solver, auto-rotation, auto-plan (auto-plan adds defensives to a plan) |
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
| checkpoint / the part before the checkpoint | Checkpoint / der Teil vor dem Checkpoint | checkpoint / la partie avant le checkpoint | チェックポイント / チェックポイントより前の部分 | 检查点 / 检查点之前的部分 |
| mitigation | Mitigation | Atténuation | 軽減 | 减伤 |
| shield | Schild | Bouclier | バリア | 护盾 |
| recast | Wiederverwendung | Temps de recharge | リキャスト | 复唱 |
| ended by hand / Ends after | von Hand beendet / Endet nach | arrêtée à la main / Prend fin après | 手動で終了 / 終了までの時間 | 手动结束 / 提前结束于 |
| raidwide / targeted / stack | Ganze Gruppe / Gezielt / Sammeln | Toute l’équipe / Ciblée / Package | 全体攻撃 / 指定対象 / 頭割り | 全体攻击 / 指定目标 / 分摊 |
| the boss's target | Ziel des Bosses | Cible du boss | ボスのターゲット | BOSS的目标 |
| boss template | Boss-Vorlage | Modèle de boss | ボステンプレート | 副本模板 |
| preset | Voreinstellung | Préréglage | プリセット | 预设 |
| attack catalog | Angriffskatalog | Catalogue d’attaques | 攻撃カタログ | BOSS技能库 |
| attack palette / attack chips / Stamp | Angriffspalette / Angriffs-Chips / Stempeln | Palette d’attaques / Pastilles d’attaques / Tampon | 攻撃パレット / 攻撃チップ / スタンプ | BOSS技能面板 / BOSS技能标签 / 图章 |
| sequence | Sequenz | Séquence | シーケンス | 序列 |
| repeat | Wiederholen | Répéter | 繰り返す | 重复 |
| Change job / counterpart | Job wechseln / Entsprechung | Changer de job / équivalent | ジョブを変更 / 対応アビリティ | 更换职业 / 对应技能 |
| carried / does not fit / left out | übernommen / passt nicht / weggelassen | reprise / ne tient pas / laissée de côté | 引き継ぐ / 入らない / 外す | 沿用 / 放不下 / 舍弃 |
| role slot / stand-in / counted as | Rollenplatz / Stellvertreter / zählt als | emplacement de rôle / capacité de substitution / compte comme | ロール枠 / 代替アビリティ / 〜として計算 | 职能位 / 代表技能 / 按…计算 |
| warning | Warnung | Avertissement | 警告 | 警告 |
| fight level | Kampfstufe | Niveau du combat | 戦闘レベル | 战斗等级 |
| auto-plan | Auto-Plan | Plan auto | 自動プラン | 自动规划 |
| rotation / rotation planner | Rotation / Rotationsplaner | Rotation / Planificateur de rotation | スキル回し / スキル回しプランナー | 循环 / 循环规划 |
| opener / loop / pass | Opener / Schleife / Durchgang | Ouverture / Boucle / Passage | 開幕 / ループ / 周（N 周目） | 起手 / 循环段 / 轮 |
| opener image | Opener-Bild | Image de l'ouverture | 開幕の画像 | 起手图 |
| version / automatic version / Restore / version differences | Version / automatische Version / Wiederherstellen / Versionsunterschiede | Version / version automatique / Restaurer / Différences entre versions | バージョン / 自動バージョン / 復元 / バージョンの差分 | 版本 / 自动版本 / 恢复 / 版本差异 |
| Share / Who can change this plan | Teilen / Wer diesen Plan ändern kann | Partager / Qui peut modifier ce plan | 共有 / このプランを変更できる人 | 分享 / 谁可以修改此方案 |
| Anyone with the link / Only editors | Alle mit dem Link / Nur Bearbeiter | Toute personne ayant le lien / Éditeurs uniquement | リンクを知っている全員 / 編集者のみ | 任何有链接的人 / 仅限编辑者 |
| owner / editor / view-only / invite link / Leave | Besitzer / Bearbeiter / nur zum Ansehen („Nur ansehen“) / Einladungslink / Verlassen | propriétaire / éditeur / consultation seule / lien d'invitation / Quitter | 持ち主 / 編集者 / 閲覧のみ / 招待リンク / 抜ける | 所有者 / 编辑者 / 仅查看 / 邀请链接 / 退出 |
| published plan / Publish / Update the published copy / Unpublish | veröffentlichter Plan / Veröffentlichen / Veröffentlichte Kopie aktualisieren / Veröffentlichung aufheben | plan publié / Publier / Mettre à jour la copie publiée / Dépublier | 公開プラン / 公開 / 公開中のコピーを更新 / 公開を取り消す | 已发布方案 / 发布 / 更新已发布的副本 / 取消发布 |
| the notes of a plan or of a rotation (the note of one use, or on an ability of a rotation) | Notizen (Notiz) | notes (note) | ノート（メモ） | 笔记（备注） |
| like / bookmark / Report this plan / moderator | Gefällt mir (Likes) / Lesezeichen / Diesen Plan melden / Moderator | J'aime / marque-page / Signaler ce plan / modérateur | いいね / ブックマーク / このプランを通報 / モデレーター | 点赞 / 收藏 / 举报此方案 / 管理员 |
| published rotation / Published rotations (the page) / Report this rotation | veröffentlichte Rotation / Veröffentlichte Rotationen / Diese Rotation melden | rotation publiée / Rotations publiées / Signaler cette rotation | 公開スキル回し / 公開スキル回し / このスキル回しを通報 | 已发布循环 / 已发布循环 / 举报此循环 |
| report statistics / reached / Not reached | Berichtsstatistik / erreicht / Nicht erreicht | Statistiques du rapport / atteint / Non atteinte | レポートの統計 / 到達した / 未到達 | 报告统计 / 到达 / 未到达 |
| aligned / Follow the boss's timeline | ausgerichtet / Der Zeitleiste des Bosses folgen | aligné / Suivre la chronologie du boss | 合わせた / ボスのタイムラインに合わせる | 对齐 / 跟随BOSS的时间轴 |
| stretch / shift / ahead / behind | Abschnitt / Verschiebung / voraus / hinterher | portion / décalage / d'avance / de retard | 区間 / ずれ / 先行 / 遅れ | 区段 / 偏移 / 超前 / 落后 |
| potency | Attacke-Wert | Puissance | 威力 | 威力 |
| gauge | Balken | Jauge | ゲージ | 量谱 |
| potion | Arznei | Médicament | 薬品 | 药品 |
| party buff / a buff of your own | Gruppen-Buff / ein eigener Buff | Buff de groupe / un buff à vous | パーティーのバフ / 自分で決めるバフ | 小队增伤 / 自定义增益 |
| weaponskill / spell / oGCD ability | Waffenfertigkeit / Zauber / Fähigkeit (oGCD) | Technique d'arme / Sort / Capacité (oGCD) | ウェポンスキル / 魔法 / アビリティ (oGCD) | 战技 / 魔法 / 能力技 |
| gear set / best in slot (BiS) | Ausrüstungsset / BiS | Set d'équipement / BiS | 装備セット / 最終装備（BiS） | 配装 / 毕业装（BiS） |
| animation lock | Animationssperre | Blocage d'animation | アニメーションロック | 动画锁 |
| Improve / Fill / Optimize | Verbessern / Auffüllen / Optimieren | Améliorer / Remplir / Optimiser | 改善 / 自動入力 / 最適化 | 改进 / 填充 / 优化 |
| hold / Release hold | Haltezeit / Haltezeit lösen | maintien / Lever le maintien | ホールド / ホールドを解除 | 定时 / 解除定时 |

Ability and job names come from the job data (`translation` in `src/Jobs/FFXIV/*.ts`), never
from memory: the official job guides of each language are the source.

In the rotation planner, the names of abilities, statuses and potions come from the game data
under `src/core/Rotation/data` (written by `tools/rotation-data` from XIVAPI), and the potency
and gauge words above are the ones the game's own tooltips use in each language.

In Chinese, write **BOSS** in capitals, as the rest of the UI does.
