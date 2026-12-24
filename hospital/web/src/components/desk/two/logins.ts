import "server-only";
import { apiData } from "@/api/base";
import type { Me, Paged, User } from "@/lib/base-types";
import { can } from "@/lib/can";
import type { LoginOption } from "./doctor-form";

/** Active logins to choose from, or null when this person may not see them. */
export async function loadLogins(me: Me): Promise<LoginOption[] | null> {
  if (!can(me, "users")) return null;
  const users = await apiData<Paged<User> | null>("/users", null, { status: "active", limit: 100 });
  return users && users.items.map((u) => ({ _id: u._id, name: u.name, role: u.title || u.role?.name || "" }));
}
