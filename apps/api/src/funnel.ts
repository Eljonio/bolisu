/** Prints the funnel from first visit to day-7 return as Markdown. Usage: node apps/api/src/funnel.ts */
import { pathToFileURL } from "node:url";
import { connect, type Db } from "./db.ts";

type Row = {
  source: string;
  visited: number;
  signed: number;
  grouped: number;
  spent: number;
  due: number;
  back: number;
};

/**
 * A visitor counts once, under the campaign of the first visit. "aha" is an expense in a group with
 * at least two members. Day-7 return is measured only for people who signed up at least 7 days ago.
 */
export async function funnel(db: Db): Promise<Row[]> {
  const { rows } = await db.query<Row>(`
    with first_visit as (
      select distinct on (visitor_id) visitor_id, coalesce(source, 'direct') as source
      from visits order by visitor_id, day
    ), people as (
      select u.id, u.created_at::date as day, coalesce(v.source, 'unknown') as source,
        exists (select from members m where m.user_id = u.id) as grouped,
        exists (
          select from members m join entries e on e.group_id = m.group_id and e.kind = 'expense'
          where m.user_id = u.id
            and (select count(*) from members o where o.group_id = m.group_id) > 1
        ) as spent,
        exists (
          select from activity a where a.user_id = u.id
            and a.day between u.created_at::date + 7 and u.created_at::date + 13
        ) as back
      from users u left join first_visit v on v.visitor_id = u.visitor_id
    ), signed as (
      select source, count(*) as signed, count(*) filter (where grouped) as grouped,
        count(*) filter (where spent) as spent,
        count(*) filter (where day <= current_date - 7) as due,
        count(*) filter (where day <= current_date - 7 and back) as back
      from people group by source
    ), visited as (select source, count(*) as visited from first_visit group by source)
    select coalesce(v.source, s.source) as source, coalesce(visited, 0) as visited,
      coalesce(signed, 0) as signed, coalesce(grouped, 0) as grouped, coalesce(spent, 0) as spent,
      coalesce(due, 0) as due, coalesce(back, 0) as back
    from visited v full join signed s on s.source = v.source order by visited desc, source`);
  return rows;
}

export function toMarkdown(rows: Row[]): string {
  const line = (row: Row) =>
    `| ${row.source} | ${row.visited} | ${row.signed} | ${row.grouped} | ${row.spent} | ${row.due ? `${row.back} of ${row.due}` : "too early"} |`;
  return [
    "| Source | Visited | Signed up | In a group | Shared an expense | Back after a week |",
    "| --- | ---: | ---: | ---: | ---: | ---: |",
    ...rows.map(line),
  ].join("\n");
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is required");
  const db = connect(url, 1);
  console.log(toMarkdown(await funnel(db)));
  await db.end();
}
