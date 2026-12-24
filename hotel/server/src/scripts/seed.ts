import "dotenv/config";
import mongoose from "mongoose";
import { OWNER_KEY } from "../config/actions";
import Org from "../models/org.model";
import User from "../models/user.model";
import { ensureRoles } from "../services/role.service";
import { addTaxRules } from "./tax-rules";

/** Creates the first organisation and its owner from the SEED_* values in .env. */
async function main() {
  const { MONGODB_URI, SEED_ORG_NAME, SEED_OWNER_NAME, SEED_OWNER_EMAIL, SEED_OWNER_PASSWORD } = process.env;
  if (!SEED_ORG_NAME || !SEED_OWNER_NAME || !SEED_OWNER_EMAIL || (SEED_OWNER_PASSWORD ?? "").length < 8)
    throw new Error("Set SEED_ORG_NAME, SEED_OWNER_NAME, SEED_OWNER_EMAIL and SEED_OWNER_PASSWORD (8+ characters)");
  await mongoose.connect(MONGODB_URI as string);
  const slug = SEED_ORG_NAME.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  const org = (await Org.findOne({ slug })) ?? (await Org.create({ name: SEED_ORG_NAME, slug }));
  const roles = await ensureRoles(org._id);
  await addTaxRules(org._id);
  const email = SEED_OWNER_EMAIL.toLowerCase();
  if (await User.exists({ email })) console.log("The owner already exists");
  else {
    await User.create({ org: org._id, name: SEED_OWNER_NAME, email, password: SEED_OWNER_PASSWORD, role: roles[OWNER_KEY]._id });
    console.log(`Created ${org.name} and its owner`);
  }
}

main()
  .catch((err) => {
    console.error(err.message);
    process.exitCode = 1;
  })
  .finally(() => mongoose.disconnect());
