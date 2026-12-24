"use client";

import { Button } from "@/components/ui/button";

export default function ErrorPage({ reset }: { error: Error; reset: () => void }) {
  return (
    <div className="mx-auto grid min-h-[60dvh] max-w-md place-content-center px-6 text-center">
      <h1 className="text-xl font-semibold">This page could not load</h1>
      <p className="mt-2 text-sm text-muted-foreground">The server may be restarting. Your work is saved. Try again in a moment.</p>
      <Button className="mx-auto mt-5" onClick={reset}>Try again</Button>
    </div>
  );
}
