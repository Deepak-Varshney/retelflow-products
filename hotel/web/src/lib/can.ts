import type { Action, Me } from "./base-types";

export const can = (me: Pick<Me, "permissions">, resource: string, action: Action = "read") => Boolean(me.permissions[resource]?.includes(action));

/** The role that always holds every permission and cannot be edited. */
export const OWNER_KEY: string = "owner";
