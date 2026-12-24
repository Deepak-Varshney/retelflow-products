export const ACTIONS = ["read", "create", "update", "delete"] as const;
export type Action = (typeof ACTIONS)[number];
export type Permissions = Record<string, Action[]>;
export type Resource = { key: string; label: string; group: string };
export type DefaultRole = { key: string; name: string; description: string; permissions: Permissions };

export const BASE_RESOURCES: Resource[] = [
  { key: "users", label: "Staff and logins", group: "Administration" },
  { key: "roles", label: "Roles", group: "Administration" },
  { key: "settings", label: "Settings", group: "Administration" },
  { key: "activity", label: "Activity log", group: "Administration" },
];

/** The role that always holds every permission and cannot be edited. */
export const OWNER_KEY: string = "owner";
