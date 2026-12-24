import { apiData } from "@/api/base";
import { SettingsForm } from "@/components/desk/two/settings-form";
import { TaxRates } from "@/components/desk/two/tax-rates";
import { getMe } from "@/lib/session";
import { todayIST } from "@/lib/format";
import type { HotelDay, HotelSettings, TaxRule } from "@/lib/types";

/** Product settings, saved with saveSettings from @/actions/admin. The server fills in every default. */
export async function ProductSettings({ settings, editable }: { settings: Record<string, unknown>; editable: boolean }) {
  const [me, rules, day] = await Promise.all([getMe(), apiData<TaxRule[]>("/tax-rules", []), apiData<HotelDay>("/hotel-day", { businessDate: todayIST(), auditDue: false })]);
  return (
    <>
      <SettingsForm settings={settings as HotelSettings} editable={editable} />
      <TaxRates rules={rules} businessDate={day.businessDate} editable={editable} registered={Boolean(me.org.gstin)} />
    </>
  );
}
