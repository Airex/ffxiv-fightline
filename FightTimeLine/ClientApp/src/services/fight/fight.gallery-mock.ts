import { Observable, of, throwError } from "rxjs";
import { delay } from "rxjs/operators";
import type { GalleryFight, GalleryPage, GalleryQuery, PublishedPlan, PublishRequest } from "../../core/Gallery";
import { defaultFilter, defaultView, IFight } from "../../core/Models";

/** Smaller than the server's 24, so that Load more is there to look at. */
const PAGE_SIZE = 6;

/** A published plan of the mock, with the copy and the plan it was made from. */
interface KeptPlan {
  plan: PublishedPlan;
  data: string;
  source: string;
}

/** The copy's id: 32 hex digits, as the server gives. */
const newId = (): string => Array.from({ length: 32 }, () => Math.floor(Math.random() * 16).toString(16)).join("");

const refuse = <T>(status: number, error?: string): Observable<T> =>
  throwError(() => ({ status, ...(error ? { error: { error } } : {}) }));

/** An example copy: the jobs of the plan with a use or two of the first, and an attack each half a minute. */
function exampleData(jobs: readonly string[], attacks: number, step: number): string {
  const time = (seconds: number) => [Math.floor(seconds / 60), seconds % 60].map((n) => String(n).padStart(2, "0")).join(":");
  return JSON.stringify({
    boss: {
      id: "", name: "", userName: "", isPrivate: false, ref: "",
      data: JSON.stringify({
        attacks: Array.from({ length: attacks }, (_, i) => ({
          id: "b-example|" + (i + 1),
          ability: {
            name: i % 3 === 2 ? "Example Buster" : "Example Raidwide",
            type: i % 3 === 2 ? 1 : 2,
            hitPattern: i % 3 === 2 ? "targeted" : "raidwide",
            ...(i % 3 === 2 ? { hitTargets: ["@target"] } : {}),
            offset: time((i + 1) * step),
            rawDamage: i % 3 === 2 ? 280000 : 150000,
          },
        })),
        downTimes: [],
      }),
    },
    initialTarget: "j-example|1",
    filter: defaultFilter(),
    view: defaultView(),
    level: 100,
    shieldsCarryOver: true,
    jobs: jobs.map((name, i) => ({ id: "j-example|" + (i + 1), name, order: i + 1 })),
    abilityMaps: [],
    abilities: jobs.includes("WAR")
      ? [{ id: "u-example|1", job: "j-example|" + (jobs.indexOf("WAR") + 1), name: "Reprisal", start: time(step - 5), settings: "null" }]
      : [],
    stances: [],
    encounter: "",
  });
}

const EXAMPLE_FIGHTS = [
  { reference: 1079, fightName: "Futures Rewritten" },
  { reference: 101, fightName: "Vamp Fatale" },
  { reference: 104, fightName: "Lindwurm" },
];

const EXAMPLE_PARTIES = [
  ["WAR", "DRK", "WHM", "SCH", "SAM", "NIN", "BRD", "PCT"],
  ["PLD", "GNB", "AST", "SGE", "DRG", "RPR", "MCH", "BLM"],
  ["Tank", "Tank", "Pure healer", "Barrier healer", "Melee", "Melee", "Ranged", "Caster"],
];

/** The gallery the mock starts with: plans of others and of the mock user, one of them removed by a moderator. */
function examples(user: string): KeptPlan[] {
  const example = (index: number, title: string, owner: string, more: Partial<PublishedPlan> = {}): KeptPlan => {
    const jobs = EXAMPLE_PARTIES[index % EXAMPLE_PARTIES.length];
    const attacks = 6 + index;
    const mine = owner === user;
    return {
      source: "example-source-" + index,
      data: exampleData(jobs, attacks, 30),
      plan: {
        // the same after the page is loaded again, so a link to one keeps working
        id: "e".repeat(30) + String(index).padStart(2, "0"),
        title,
        description: null,
        owner,
        ...EXAMPLE_FIGHTS[index % EXAMPLE_FIGHTS.length],
        jobs,
        level: 100,
        attacks,
        length: attacks * 30,
        likes: 40 - index * 4,
        liked: false,
        bookmarked: false,
        updatedSince: false,
        published: `2026-12-${String(index + 1).padStart(2, "0")}T10:00:00+00:00`,
        modified: `2026-12-${String(index + 10)}T18:30:00+00:00`,
        mine,
        canRemove: mine,
        removed: null,
        ...more,
      },
    };
  };
  return [
    example(0, "Clean P1 to P5, two mits on every raidwide", "Alice", {
      description: "Written for a group that greeds. The healers alternate, and both tanks keep Reprisal for the second half.",
      liked: true,
    }),
    example(1, "Week one plan", "Bob", { bookmarked: true, updatedSince: true }),
    example(2, "Any party, by role", "Carol"),
    // as an administrator sees another's plan: it can be unpublished with a reason
    example(3, "A plan a moderator may remove", "Dave", { canRemove: true }),
    example(4, "Enrage check", "Alice"),
    example(5, "My first published plan", user),
    example(6, "Copied without asking", user, {
      removed: { reason: "The description had another player's name in it.", date: "2026-12-20T12:00:00+00:00" },
    }),
    example(7, "Late weeks, fewer healer GCDs", "Erin"),
    example(8, "Practice pulls", "Frank", { bookmarked: true }),
  ];
}

/** The published plans of the mock service: kept until the page is loaded again. */
export class GalleryMock {
  private kept: KeptPlan[];

  constructor(private readonly user: string) {
    this.kept = examples(user);
  }

  /** A published plan opened as a plan, or none with that id. */
  fight(id: string): IFight | null {
    const found = this.find(id);
    return found
      ? {
          id: found.plan.id,
          name: found.plan.title,
          userName: found.plan.owner,
          data: found.data,
          game: "ffxiv",
          isDraft: false,
          editorsOnly: true,
          canEdit: false,
          role: "none",
          published: { ...found.plan },
        }
      : null;
  }

  list(query: GalleryQuery, page: number): Observable<GalleryPage> {
    const text = query.q.toLowerCase();
    const found = this.kept
      .map((k) => k.plan)
      .filter((p) =>
        (query.list === "mine" ? p.mine : !p.removed && (query.list === "all" || p.bookmarked))
        && (!query.fight || p.reference === query.fight)
        && query.with.every((j) => p.jobs.includes(j))
        && !query.without.some((j) => p.jobs.includes(j))
        && (!text || p.title.toLowerCase().includes(text) || p.owner.toLowerCase().includes(text)))
      .sort((a, b) => (query.sort === "top" ? b.likes - a.likes : 0) || b.modified.localeCompare(a.modified));
    const items = found.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE).map((p) => ({ ...p }));
    return of({ items, total: found.length, page, pageSize: PAGE_SIZE }).pipe(delay(150));
  }

  fights(): Observable<GalleryFight[]> {
    const counts = new Map<number, GalleryFight>();
    for (const { plan } of this.kept.filter((k) => !k.plan.removed)) {
      const fight = counts.get(plan.reference) || { reference: plan.reference, name: plan.fightName, count: 0 };
      fight.count++;
      counts.set(plan.reference, fight);
    }
    return of([...counts.values()].sort((a, b) => b.count - a.count)).pipe(delay(150));
  }

  plan(id: string): Observable<PublishedPlan> {
    const found = this.find(id);
    return found ? of({ ...found.plan }).pipe(delay(150)) : refuse(404);
  }

  from(fight: string): Observable<PublishedPlan | null> {
    const found = this.kept.find((k) => k.source === fight.toLowerCase());
    return of(found ? { ...found.plan } : null).pipe(delay(150));
  }

  publish(request: PublishRequest): Observable<PublishedPlan> {
    const source = request.fight.toLowerCase();
    let found = this.kept.find((k) => k.source === source);
    if (found?.plan.removed) {
      return refuse(409, "removed");
    }
    const now = new Date().toISOString();
    if (!found) {
      if (this.kept.filter((k) => k.plan.mine).length >= 50) {
        return refuse(409, "limit");
      }
      found = {
        source,
        data: "",
        plan: {
          id: newId(), owner: this.user, likes: 0, liked: false, bookmarked: false, updatedSince: false,
          published: now, mine: true, canRemove: true, removed: null,
        } as PublishedPlan,
      };
      this.kept.push(found);
    }
    const { fight: _fight, data, ...told } = request;
    Object.assign(found.plan, told, { modified: now });
    found.data = data;
    return of({ ...found.plan }).pipe(delay(150));
  }

  unpublish(id: string, reason?: string): Observable<void> {
    const found = this.find(id);
    if (!found) {
      return refuse(404);
    }
    if (found.plan.mine) {
      this.kept = this.kept.filter((k) => k !== found);
    } else if (!found.plan.canRemove) {
      return refuse(403);
    } else if (!reason?.trim()) {
      return refuse(400, "reason");
    } else {
      found.plan.removed = { reason: reason.trim(), date: new Date().toISOString() };
    }
    return of(undefined).pipe(delay(150));
  }

  like(id: string, on: boolean): Observable<{ likes: number; liked: boolean }> {
    const plan = this.find(id)?.plan;
    if (!plan) {
      return refuse(404);
    }
    if (plan.mine) {
      return refuse(400, "own");
    }
    if (plan.liked !== on) {
      plan.liked = on;
      plan.likes += on ? 1 : -1;
    }
    return of({ likes: plan.likes, liked: plan.liked }).pipe(delay(150));
  }

  bookmark(id: string, on: boolean): Observable<{ bookmarked: boolean }> {
    const plan = this.find(id)?.plan;
    if (!plan) {
      return refuse(404);
    }
    plan.bookmarked = on;
    plan.updatedSince = false;
    return of({ bookmarked: on }).pipe(delay(150));
  }

  seen(id: string): Observable<void> {
    const plan = this.find(id)?.plan;
    if (plan) {
      plan.updatedSince = false;
    }
    return of(undefined);
  }

  complain(id: string): Observable<void> {
    return this.find(id) ? of(undefined).pipe(delay(150)) : refuse(404);
  }

  private find(id: string): KeptPlan | undefined {
    return this.kept.find((k) => k.plan.id === (id || "").toLowerCase());
  }
}
