"use client";

/** Prints one of our /print pages without leaving the screen. Phones open the page instead. */
export function printPath(path: string) {
  if (window.matchMedia("(pointer: coarse)").matches) {
    if (!window.open(path, "_blank")) window.location.assign(path);
    return;
  }
  const back = document.activeElement as HTMLElement | null;
  document.getElementById("print-frame")?.remove();
  const frame = document.createElement("iframe");
  frame.id = "print-frame";
  frame.title = "Print";
  frame.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden";
  frame.onload = async () => {
    const page = frame.contentWindow;
    if (!page?.location.pathname.startsWith("/print/")) return;
    await page.document.fonts.ready;
    page.onafterprint = () => back?.focus();
    page.focus();
    page.print();
  };
  frame.src = path;
  document.body.append(frame);
}

/** After giving a token: prints at the counter, unless this desk switched it off or is a phone. */
export function printTokenNow(id: string) {
  if (window.matchMedia("(pointer: coarse)").matches || document.cookie.includes("print-tokens=no")) return;
  printPath(`/print/token/${id}`);
}
