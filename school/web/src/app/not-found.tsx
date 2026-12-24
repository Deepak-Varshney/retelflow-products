import Link from "next/link";
import { Button } from "@/components/ui/button";

export default function NotFound() {
  return (
    <div className="mx-auto grid min-h-[70dvh] max-w-md place-content-center px-6 text-center">
      <h1 className="text-xl font-semibold">Page not found</h1>
      <p className="mt-2 text-sm text-muted-foreground">It may have been moved, or your role cannot open it.</p>
      <Button className="mx-auto mt-5" render={<Link href="/" />} nativeButton={false}>Go to home</Button>
    </div>
  );
}
