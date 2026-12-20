import { Injectable } from "@angular/core";
import { Observable, of, throwError } from "rxjs";
import { expand, take, concat, toArray, map, delay } from "rxjs/operators";
import {
  IBoss,
  IFight,
  IBossSearchEntry,
  ISyncData,
  SyncOperation,
  ICommandEntry,
} from "../../core/Models";
import { ISyncPage, ISyncReceipt } from "../../core/Collab/FightSyncSession";
import { IAttackCatalog, IAttackCatalogSummary } from "../../core/AttackCatalogs";
import { IFightService } from "./fight.service-interface";
import { IPlanVersion, IPlanVersionData } from "../../core/PlanVersions";

/** Where the mock keeps the catalogs made on this device. */
const CATALOGS_KEY = "catalogs_mock";
/** Where the mock keeps the versions of plans made on this device. */
const VERSIONS_KEY = "versions_mock";
/** The user of the mock sign-in. */
const MOCK_USER = "Dummy";

@Injectable()
export class FightsMockService implements IFightService {
  // ids of the commands made on this page, above those of the example fight
  private lastCommandId = 1000;

  newFight(fraction: string = ""): Observable<IFight> {
    return of({
      id: "dummy", // +Guid.create().toString().toLowerCase().replace(/-/,""),
      name: "dummy",
      userName: "dummy",
      data: null,
      isDraft: true,
      dateModified: new Date(),
      dateCreated: new Date(),
      game: "ffxiv",
    });
  }

  addCommands(fight: string, origin: string, first: number, connection: string | null, commands: string[]): Observable<ISyncReceipt> {
    const ms = localStorage.getItem("fight_mock");
    const d = !!ms ? JSON.parse(ms) : [];
    commands.forEach((data) => d.push({ data }));
    localStorage.setItem("fight_mock", JSON.stringify(d));
    const prev = this.lastCommandId;
    const ids = commands.map(() => ++this.lastCommandId);
    return of({ prev, ids });
  }

  getCommandsAfter(fight: string, after: number): Observable<ISyncPage> {
    return of({ items: [], lastId: this.lastCommandId });
  }

  getCommandsSince(fight: string, timestamp: number): Observable<ISyncPage> {
    const d = this.exampleCommands();
    return of({
      items: d.map((entry, index) => ({ id: index + 1, data: entry.data })),
      lastId: this.lastCommandId,
    });
  }

  private exampleCommands(): ICommandEntry[] {
    const d = [
      {
        userName: "anonymous",
        fight: "3eff65a9fabc4db1a47e250dfb6ed4e9",
        data: '{"name":"combined","params":{"commands":[{"name":"addJob","params":{"id":"j6df19054-60cc-9920-e9bf-47d913373536|1","jobName":"WAR","prevBossTarget":"boss","doUpdates":true,"pet":null}},{"name":"changeJobStats","params":{"id":"j6df19054-60cc-9920-e9bf-47d913373536|1","newData":"{\\"attackMagicPotency\\":2900,\\"weaponDamage\\":126,\\"criticalHit\\":0,\\"determination\\":1806,\\"tenacity\\":615,\\"directHit\\":0,\\"hp\\":102637}"}}]}}',
        timestamp: "2023-05-02T22:32:47.266165+00:00",
      },
      {
        userName: "anonymous",
        fight: "3eff65a9fabc4db1a47e250dfb6ed4e9",
        data: '{"name":"addBossAttack","params":{"id":"b6df19054-60cc-9920-e9bf-47d913373536|3","attack":{"offset":"02:58","name":"sdfsdfsdf","type":0,"source":null,"description":null,"tags":null,"rawDamage":null,"color":null,"syncSettings":null}}}',
        timestamp: "2023-05-02T22:32:49.874985+00:00",
      },
      {
        userName: "anonymous",
        fight: "3eff65a9fabc4db1a47e250dfb6ed4e9",
        data: '{"name":"changeBossAttack","params":{"id":"b6df19054-60cc-9920-e9bf-47d913373536|3","attack":{"offset":"02:58","name":"sdfsdfsdf","type":0,"source":null,"description":null,"tags":null,"rawDamage":105000,"color":null,"syncSettings":null},"updateAllWithSameName":false}}',
        timestamp: "2023-05-02T22:33:04.848574+00:00",
      },
      {
        userName: "anonymous",
        fight: "3eff65a9fabc4db1a47e250dfb6ed4e9",
        data: '{"name":"useAbility","params":{"id":"u6df19054-60cc-9920-e9bf-47d913373536|6","jobGroup":"j6df19054-60cc-9920-e9bf-47d913373536|1","abilityName":"Reprisal","time":"02:50","loaded":false,"jobActor":null,"settings":null}}',
        timestamp: "2023-05-02T22:33:22.992551+00:00",
      },
      {
        userName: "anonymous",
        fight: "3eff65a9fabc4db1a47e250dfb6ed4e9",
        data: '{"name":"combined","params":{"commands":[{"name":"moveAbility","params":{"id":"u6df19054-60cc-9920-e9bf-47d913373536|6","moveTo":"02:55"}}]}}',
        timestamp: "2023-05-02T22:33:27.701555+00:00",
      },
      {
        userName: "anonymous",
        fight: "3eff65a9fabc4db1a47e250dfb6ed4e9",
        data: '{"name":"useAbility","params":{"id":"u6df19054-60cc-9920-e9bf-47d913373536|11","jobGroup":"j6df19054-60cc-9920-e9bf-47d913373536|1","abilityName":"Bloodwhetting","time":"02:53","loaded":false,"jobActor":null,"settings":null}}',
        timestamp: "2023-05-02T22:33:35.275995+00:00",
      },
      {
        userName: "anonymous",
        fight: "3eff65a9fabc4db1a47e250dfb6ed4e9",
        data: '{"name":"combined","params":{"commands":[{"name":"moveAbility","params":{"id":"u6df19054-60cc-9920-e9bf-47d913373536|11","moveTo":"02:56"}}]}}',
        timestamp: "2023-05-02T22:33:42.237225+00:00",
      },
      {
        userName: "anonymous",
        fight: "3eff65a9fabc4db1a47e250dfb6ed4e9",
        data: '{"name":"combined","params":{"commands":[{"name":"moveAbility","params":{"id":"u6df19054-60cc-9920-e9bf-47d913373536|6","moveTo":"03:11"}}]}}',
        timestamp: "2023-05-02T22:34:53.666922+00:00",
      },
      {
        userName: "anonymous",
        fight: "3eff65a9fabc4db1a47e250dfb6ed4e9",
        data: '{"name":"combined","params":{"commands":[{"name":"moveAbility","params":{"id":"u6df19054-60cc-9920-e9bf-47d913373536|11","moveTo":"02:50"}}]}}',
        timestamp: "2023-05-02T22:48:19.462529+00:00",
      },
    ];
    return d;
  }

  getBosses(
    reference: number,
    searchString: string,
    privateOnly: boolean
  ): Observable<IBossSearchEntry[]> {
    const source = of(1);
    const example = source.pipe(
      // recursively call supplied function
      expand((val) => {
        return of(val + 1);
      }),
      // call 5 times
      take(50),
      map(
        (x) =>
          ({
            id: (reference * 1000 + Number(x)).toString(),
            name: reference + " name " + x,
            // every fifth template is made by the user of the authentication mock
            owner: x % 5 === 1 ? "Dummy" : "Someone",
            canRemove: x % 5 === 1,
            modifiedDate: new Date(2026, 0, x),
          } as IBossSearchEntry)
      ),
      concat(),
      toArray(),
      delay(1000)
    );
    return example;
  }

  getBoss(id: string): Observable<IBoss> {
    return of({
      id,
      name: "test boss",
      // the encounter getBosses lists this id under
      ref: Math.floor(Number(id) / 1000) || 1,
      isPrivate: false,
      data: JSON.stringify({
        attacks: [
          {
            id: "b56b029a6-d8ba-52eb-c034-d89d022d4c6d|1",
            ability: {
              name: "test1",
              type: 1,
              isAoe: null,
              isShareDamage: null,
              isTankBuster: null,
              offset: "09: 24",
              syncSettings: JSON.stringify({
                offset: "00:00",
                condition: {
                  operation: SyncOperation.And,
                  operands: [
                    {
                      type: "name",
                      payload: {
                        name: "Flamethrower",
                      },
                      description: "nothing new",
                    },
                  ],
                },
              } as ISyncData),
            },
          },
          {
            id: "b56b029a6 - d8ba - 52eb - c034 - d89d022d4c6d|2",
            ability: {
              name: "test2",
              type: 2,
              isAoe: null,
              isShareDamage: null,
              isTankBuster: null,
              offset: "13: 50",
              syncSettings: null,
            },
          },
          {
            id: "b56b029a6 - d8ba - 52eb - c034 - d89d022d4c6d|3",
            ability: {
              name: "test3",
              type: 0,
              isAoe: null,
              isShareDamage: null,
              isTankBuster: null,
              offset: "18: 50",
              syncSettings: null,
            },
          },
        ],
        downTimes: [
          { id: "d1", start: "10:00", end: "12:30", color: "rgba(255, 0, 0, 0.4)", comment: "" },
        ],
      }),
      userName: "",
    } as IBoss).pipe(delay(1000));
  }

  saveBoss(boss: IBoss): Observable<IBoss> {
    return of(boss);
  }

  // ---- catalogs of boss attacks: kept in the browser, with one of somebody else for every boss

  private storedCatalogs(): IAttackCatalog[] {
    try {
      const stored = JSON.parse(localStorage.getItem(CATALOGS_KEY) || "[]");
      return Array.isArray(stored) ? stored : [];
    } catch {
      return [];
    }
  }

  /** A public catalog of another user: what cannot be changed, and can be copied. */
  private exampleCatalog(reference: number): IAttackCatalog {
    return {
      id: "example" + reference,
      name: "Example attacks",
      owner: "Alice",
      isPrivate: false,
      game: "ffxiv",
      ref: reference,
      mine: false,
      modifiedDate: "2026-12-01T10:00:00+00:00",
      attacks: [
        { name: "Example Raidwide", type: 2, hitPattern: "raidwide", tags: ["AoE"], rawDamage: 150000 },
        { name: "Example Buster", type: 1, hitPattern: "targeted", hitTargets: ["@target"], tags: ["Tank Buster"], rawDamage: 280000 },
        { name: "Example Stack", type: 2, hitPattern: "stack", hitTargets: ["@healers"], rawDamage: 400000, source: "Add" },
      ],
      sequences: [
        {
          name: "Example opener",
          attacks: [
            { at: 0, attack: { name: "Example Raidwide", type: 2, hitPattern: "raidwide", tags: ["AoE"], rawDamage: 150000 } },
            { at: 12, attack: { name: "Example Buster", type: 1, hitPattern: "targeted", hitTargets: ["@target"], tags: ["Tank Buster"], rawDamage: 280000 } },
            { at: 25, attack: { name: "Example Raidwide", type: 2, hitPattern: "raidwide", tags: ["AoE"], rawDamage: 150000 } },
          ],
        },
      ],
    };
  }

  getCatalogs(reference: number, mineOnly: boolean): Observable<IAttackCatalogSummary[]> {
    const all = this.storedCatalogs().filter((c) => c.ref === reference);
    const listed = mineOnly ? all : [...all, this.exampleCatalog(reference)];
    return of(listed.map((c) => ({
      id: c.id,
      name: c.name,
      owner: c.owner,
      isPrivate: c.isPrivate,
      game: c.game,
      ref: c.ref,
      attackCount: c.attacks.length,
      sequenceCount: (c.sequences || []).length,
      mine: c.owner === MOCK_USER,
      canRemove: c.owner === MOCK_USER,
      createDate: c.createDate,
      modifiedDate: c.modifiedDate,
    }))).pipe(delay(150));
  }

  getCatalog(id: string): Observable<IAttackCatalog> {
    const found = this.storedCatalogs().find((c) => c.id === id)
      || (id.startsWith("example") ? this.exampleCatalog(Number(id.slice("example".length)) || 1) : null);
    return found
      ? of({ ...found, mine: found.owner === MOCK_USER }).pipe(delay(150))
      : throwError(() => ({ status: 404 }));
  }

  saveCatalog(catalog: IAttackCatalog): Observable<IAttackCatalog> {
    const all = this.storedCatalogs();
    const now = new Date().toISOString();
    const existing = all.find((c) => c.id && c.id === catalog.id);
    const saved: IAttackCatalog = {
      ...catalog,
      id: existing ? existing.id : "mock" + Date.now().toString(36),
      name: catalog.name.trim(),
      owner: MOCK_USER,
      // the boss of a catalog is set once
      ref: existing ? existing.ref : catalog.ref,
      game: existing ? existing.game : catalog.game || "ffxiv",
      mine: true,
      createDate: existing ? existing.createDate : now,
      modifiedDate: now,
    };
    localStorage.setItem(CATALOGS_KEY, JSON.stringify([...all.filter((c) => c.id !== saved.id), saved]));
    return of(saved).pipe(delay(150));
  }

  removeCatalogs(ids: string[]): Observable<number> {
    const all = this.storedCatalogs();
    const kept = all.filter((c) => !ids.includes(c.id));
    localStorage.setItem(CATALOGS_KEY, JSON.stringify(kept));
    return of(all.length - kept.length).pipe(delay(150));
  }

  getFight(id: string): Observable<IFight> {
    return of({
      id: "",
      name: "",
      userName: "",
      data: "{}",
      game: "ff",
    });
  }

  removeBosses(_: any[]): Observable<any> {
    return of(null);
  }

  saveFight(fight: IFight): Observable<IFight> {
    return of(fight);
  }

  /** Like the server: the user's saved plans, not the drafts. */
  getFightsForUser(): Observable<IFight[]> {
    const fights = [
      {
        id: "1",
        name: "dummy fight 1",
        data: "",
        userName: "user",
        isDraft: true,
        game: "ffxiv",
      } as IFight,
      {
        id: "2",
        name: "dummy fight 2",
        data: "",
        userName: "user",
        isDraft: true,
        game: "ffxiv",
      } as IFight,
      {
        id: "3",
        name: "dummy fight 3",
        data: "",
        userName: "user",
        isDraft: false,
        game: "ffxiv",
      } as IFight,
      {
        id: "4",
        name: "dummy fight 4",
        data: "",
        userName: "user",
        isDraft: true,
        game: "ffxiv",
      } as IFight,
      {
        id: "5",
        name: "dummy fight 5",
        data: "",
        userName: "user",
        isDraft: false,
        game: "ffxiv",
      } as IFight,
      {
        id: "6",
        name: "dummy fight 6",
        data: "",
        userName: "user",
        isDraft: true,
        game: "ffxiv",
      } as IFight,
      {
        id: "7",
        name: "dummy fight 7",
        data: "",
        userName: "user",
        isDraft: false,
        game: "ffxiv",
      } as IFight,
      {
        id: "8",
        name: "dummy fight 8",
        data: "",
        userName: "user",
        isDraft: true,
        game: "ffxiv",
      } as IFight,
      {
        id: "9",
        name: "dummy fight 9",
        data: "",
        userName: "user",
        isDraft: false,
        game: "ffxiv",
      } as IFight,
      {
        id: "10",
        name: "dummy fight 10",
        data: "",
        userName: "user",
        isDraft: true,
        game: "ffxiv",
      } as IFight,
      {
        id: "11",
        name: "dummy fight 11",
        data: "",
        userName: "user",
        isDraft: true,
        game: "ffxiv",
      } as IFight,
    ];
    return of(fights.filter((f) => !f.isDraft));
  }

  removeFights(_: any[]): Observable<any> {
    return of(null);
  }

  private storedVersions(): (IPlanVersionData & { fight: string })[] {
    try {
      const stored = JSON.parse(localStorage.getItem(VERSIONS_KEY) || "[]");
      return Array.isArray(stored) ? stored : [];
    } catch {
      return [];
    }
  }

  private keepVersions(versions: (IPlanVersionData & { fight: string })[]): void {
    localStorage.setItem(VERSIONS_KEY, JSON.stringify(versions));
  }

  private static summary(v: IPlanVersionData): IPlanVersion {
    return { id: v.id, name: v.name, automatic: v.automatic, createDate: v.createDate, userName: v.userName };
  }

  getVersions(fight: string): Observable<IPlanVersion[]> {
    const listed = this.storedVersions()
      .filter((v) => v.fight === fight)
      .sort((a, b) => b.createDate.localeCompare(a.createDate))
      .map(FightsMockService.summary);
    return of(listed).pipe(delay(150));
  }

  getVersion(fight: string, version: string): Observable<IPlanVersionData> {
    const found = this.storedVersions().find((v) => v.fight === fight && v.id === version);
    return found ? of(found).pipe(delay(150)) : throwError(() => ({ status: 404 }));
  }

  createVersion(fight: string, name: string, data: string, automatic: boolean): Observable<IPlanVersion> {
    // like the server: the oldest automatic ones go, so that there are 10 with the new one
    let all = this.storedVersions();
    if (automatic) {
      const old = all.filter((v) => v.fight === fight && v.automatic).sort((a, b) => a.createDate.localeCompare(b.createDate));
      const over = old.length - 9;
      if (over > 0) {
        const gone = new Set(old.slice(0, over).map((v) => v.id));
        all = all.filter((v) => !gone.has(v.id));
      }
    } else if (all.filter((v) => v.fight === fight && !v.automatic).length >= 50) {
      return throwError(() => ({ status: 409, error: { problem: "tooManyVersions" } }));
    }
    const made = {
      fight,
      id: "v" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
      name: name.trim(),
      automatic,
      createDate: new Date().toISOString(),
      userName: MOCK_USER,
      data,
    };
    this.keepVersions([...all, made]);
    return of(FightsMockService.summary(made)).pipe(delay(150));
  }

  renameVersion(fight: string, version: string, name: string): Observable<IPlanVersion> {
    const all = this.storedVersions();
    const found = all.find((v) => v.fight === fight && v.id === version);
    if (!found) {
      return throwError(() => ({ status: 404 }));
    }
    found.name = name.trim();
    this.keepVersions(all);
    return of(FightsMockService.summary(found)).pipe(delay(150));
  }

  removeVersion(fight: string, version: string): Observable<void> {
    this.keepVersions(this.storedVersions().filter((v) => !(v.fight === fight && v.id === version)));
    return of(undefined).pipe(delay(150));
  }
}
