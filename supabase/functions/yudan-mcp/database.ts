import postgres from "npm:postgres@3.4.11";

export interface Filter {
  keyword?: string;
  limit?: number;
  offset?: number;
  days?: number;
}
export const tools = [
  "check_connection",
  "get_stock",
  "list_low_stock",
  "list_expiring",
  "list_shopping",
  "list_wardrobe",
] as const;
export type Tool = typeof tools[number];
export type Run = (name: Tool, filter: Filter) => Promise<Record<string, unknown>>;

// Values are bound by Postgres.js. No input is interpolated into a SQL identifier.
export function database(url: string): Run {
  const pool = postgres(url, {
    prepare: false,
    max: 2,
    connect_timeout: 6,
    idle_timeout: 10,
    fetch_types: false,
    debug: false,
    onnotice: () => {},
  });
  return (name, args) =>
    pool.begin("read only", async (sql) => {
      await sql`set local statement_timeout = '4s'`;
      await sql`set local search_path = pg_catalog`;
      const [state] = await sql`select current_setting('transaction_read_only') = 'on' as ro`;
      if (state.ro !== true) throw new Error("Read-only transaction required");

      if (name === "check_connection") {
        // Validate table access and required columns without retrieving any household data.
        await sql`select p.product_code, b.available_quantity, s.received, w.deleted_at
          from public.products p, public.inventory_batches b,
               public.shopping_items s, public.wardrobe_items w where false`;
        return { readOnly: true, connected: true };
      }

      const { keyword = "", limit = 20, offset = 0, days = 30 } = args;
      const page = (rows: readonly unknown[]) => ({
        items: rows.slice(0, limit),
        nextOffset: rows.length > limit ? offset + limit : null,
      });
      switch (name) {
        case "get_stock":
        case "list_low_stock":
          return page(
            await sql`
          with stock as (
            select p.product_code, p.name, p.spec, p.category, p.unit, p.min_stock,
              coalesce(sum(b.available_quantity), 0)::int as quantity
            from public.products p
            left join public.inventory_batches b on b.product_code = p.product_code
              and b.status = 'ACTIVE' and b.available_quantity > 0
            where p.is_active = 1 and
              strpos(lower(concat_ws(' ',p.name,p.spec,p.category,p.product_code)), lower(${keyword}::text)) > 0
            group by p.product_code, p.name, p.spec, p.category, p.unit, p.min_stock
          )
          select product_code, name, spec, category, unit, min_stock, quantity
          from stock
          where (not ${name === "list_low_stock"}::boolean or quantity < min_stock)
          order by name, product_code limit ${limit + 1} offset ${offset}`,
          );
        case "list_expiring":
          return page(
            await sql`
          select p.name, p.spec, p.unit, b.batch_code, b.available_quantity as quantity,
            b.expiry_date::date::text as expires_on,
            b.expiry_date::date - (now() at time zone 'Asia/Shanghai')::date as days_left
          from public.inventory_batches b
          join public.products p on p.product_code = b.product_code
          where b.status = 'ACTIVE' and b.available_quantity > 0 and p.is_active = 1
            and b.expiry_kind = 'date'
            and b.expiry_date::date between (now() at time zone 'Asia/Shanghai')::date
              and (now() at time zone 'Asia/Shanghai')::date + ${days}::int
            and strpos(lower(concat_ws(' ',p.name,p.spec,p.category,p.product_code)), lower(${keyword}::text)) > 0
          order by b.expiry_date, b.id limit ${limit + 1} offset ${offset}`,
          );
        case "list_shopping":
          return page(
            await sql`
          select p.name, p.spec, p.unit, s.quantity, s.received,
            s.quantity - s.received as outstanding, s.status
          from public.shopping_items s
          join public.products p on p.product_code = s.product_code
          where s.status <> 'CANCELLED' and s.quantity > s.received
            and strpos(lower(concat_ws(' ',p.name,p.spec,p.category,p.product_code)), lower(${keyword}::text)) > 0
          order by s.created_at desc, s.id limit ${limit + 1} offset ${offset}`,
          );
        case "list_wardrobe":
          return page(
            await sql`
          select name, brand, category, size, status
          from public.wardrobe_items
          where deleted_at is null and
            strpos(lower(concat_ws(' ',name,brand,category,size)), lower(${keyword}::text)) > 0
          order by name, id limit ${limit + 1} offset ${offset}`,
          );
        default:
          throw new Error("Unregistered tool");
      }
    });
}
