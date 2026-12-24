import type { Metadata } from "next";
import { apiData } from "@/api/base";
import { AddMenuItem, MenuList } from "@/components/desk/two/menu-list";
import { FilterSelect, PageHeader, SearchInput } from "@/components/kit";
import type { Params } from "@/lib/base-types";
import { can } from "@/lib/can";
import { requireAccess } from "@/lib/session";
import type { MenuItem } from "@/lib/types";

export const metadata: Metadata = { title: "Menu" };

export default async function MenuPage({ searchParams }: { searchParams: Promise<Params> }) {
  const me = await requireAccess("menu");
  const { search = "", show } = await searchParams;
  const menu = await apiData<MenuItem[]>("/menu", []);
  const term = search.toLowerCase();
  const items = menu.filter((m) => (!term || `${m.name} ${m.category}`.toLowerCase().includes(term)) && (!show || m.available === (show === "on")));
  return (
    <>
      <PageHeader title="Menu" description="Switch an item off when it runs out. Guests and the desk stop seeing it at once.">
        {can(me, "menu", "create") && <AddMenuItem categories={[...new Set(menu.map((m) => m.category))]} nextSort={Math.max(0, ...menu.map((m) => m.sort)) + 1} />}
      </PageHeader>
      <div className="mb-4 flex flex-wrap gap-2">
        <SearchInput placeholder="Search the menu" />
        <FilterSelect name="show" label="All items" options={[{ value: "on", label: "Available" }, { value: "off", label: "Not available" }]} />
      </div>
      <MenuList items={items} canEdit={can(me, "menu", "update")} canRemove={can(me, "menu", "delete")} />
    </>
  );
}
