"use client";

import { useTransition } from "react";
import { TestTubeDiagonal } from "lucide-react";
import { toast } from "sonner";
import { cancelLabOrder, collectSample } from "@/actions/lab";
import { FormDialog, FormField } from "@/components/kit";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

/** One tap. The sample number stays on screen long enough to be written on the tube. */
export function CollectButton({ id, size = "lg" }: { id: string; size?: "sm" | "lg" }) {
  const [pending, start] = useTransition();
  return (
    <Button
      size={size}
      disabled={pending}
      onClick={() =>
        start(async () => {
          const result = await collectSample(id).catch(() => null);
          if (result?.success) toast.success(result.message ?? "Sample collected", { duration: 12000 });
          else toast.error(result?.message ?? "Could not save this. Try again.");
        })
      }
    >
      <TestTubeDiagonal />{pending ? "Saving" : "Collected"}
    </Button>
  );
}

export function CancelOrder({ id, orderNo, size = "lg" }: { id: string; orderNo: string; size?: "sm" | "lg" }) {
  return (
    <FormDialog trigger={<Button size={size} variant="ghost">Cancel</Button>} title={`Cancel ${orderNo}?`} description="Its charges are removed from the patient's account." action={cancelLabOrder.bind(null, id)} submitLabel="Cancel the order" successMessage="Order cancelled">
      <FormField label="Reason" name="reason"><Input id="reason" name="reason" minLength={3} maxLength={200} required className="h-9" /></FormField>
    </FormDialog>
  );
}
