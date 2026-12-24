export type Action = "read" | "create" | "update" | "delete";
export type Permissions = Record<string, Action[]>;

export type Org = {
  _id: string;
  name: string;
  slug: string;
  phone?: string;
  email?: string;
  address?: string;
  city?: string;
  state?: string;
  pincode?: string;
  gstin?: string;
  logoUrl?: string;
  settings: Record<string, unknown>;
};

export type Me = {
  _id: string;
  name: string;
  email?: string;
  phone?: string;
  title?: string;
  photoUrl?: string;
  role: string;
  roleKey: string;
  roleName: string;
  permissions: Permissions;
  linkedTo: string | null;
  isSuperadmin: boolean;
  mustChangePassword: boolean;
  unread: number;
  org: Org;
};

export type Role = { _id: string; key: string; name: string; description?: string; permissions: Permissions; isSystem: boolean; users: number };
export type Resource = { key: string; label: string; group: string };

export type User = {
  _id: string;
  name: string;
  email?: string;
  phone?: string;
  title?: string;
  role: { _id: string; key: string; name: string } | null;
  status: "active" | "inactive";
  lastLoginAt?: string;
};

export type Activity = { _id: string; userName: string; roleName?: string; action: string; entity: string; summary: string; createdAt: string };
export type LoginEntry = { _id: string; identifier: string; user?: { name: string } | null; success: boolean; reason?: string; ip?: string; createdAt: string };
export type OutgoingMessage = { _id: string; channel: string; to: string; body: string; status: "recorded" | "sent" | "failed"; createdAt: string };
export type NotificationItem = { _id: string; title: string; body?: string; href?: string; readAt?: string | null; createdAt: string };

export type Paged<T> = { items: T[]; total: number; page: number; limit: number };
export type Result<T = unknown> = { success: boolean; message?: string; data?: T };
export type Params = Record<string, string | undefined>;
