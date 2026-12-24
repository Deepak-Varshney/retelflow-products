import { OWNER_KEY, type Action } from "../config/actions";
import HotelDay from "../models/hotelDay.model";
import Role from "../models/role.model";
import User from "../models/user.model";
import { isDuplicate, type Oid } from "../utils/hotel";
import { today } from "../utils/time";

/** The day the hotel is working on. Only night audit moves it. */
export async function businessDate(org: Oid): Promise<string> {
  const found = await HotelDay.findOne({ org }).lean();
  if (found) return found.businessDate;
  const created = await HotelDay.create({ org, businessDate: today() }).catch((err) => (isDuplicate(err) ? null : Promise.reject(err)));
  return created?.businessDate ?? (await HotelDay.findOne({ org }).lean())!.businessDate;
}

/** Active users whose role allows this, for notify(). */
export async function usersWith(org: Oid, resource: string, action: Action): Promise<Oid[]> {
  const roles = await Role.find({ org, $or: [{ key: OWNER_KEY }, { [`permissions.${resource}`]: action }] }, "_id").lean();
  const users = await User.find({ org, status: "active", role: { $in: roles.map((r) => r._id) } }, "_id").lean();
  return users.map((u) => u._id);
}
