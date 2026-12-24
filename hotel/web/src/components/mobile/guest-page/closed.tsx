import { Button } from "@/components/ui/button";

/** Shown when a link has ended or the server cannot be reached. */
export function Closed({ message, retry }: { message: string; retry: string }) {
  return (
    <main className="mx-auto grid min-h-dvh max-w-sm place-content-center justify-items-center px-6 text-center">
      <span className="room-tag" data-size="lg" data-out aria-hidden><span className="room-tag-slot" /></span>
      <h1 className="mt-6 text-2xl font-semibold">This page is not open</h1>
      <p className="mt-2 text-muted-foreground">{message}</p>
      <Button variant="outline" size="lg" className="mt-6" nativeButton={false} render={<a href={retry} />}>Try again</Button>
    </main>
  );
}
