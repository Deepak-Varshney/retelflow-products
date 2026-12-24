/** Prints a /print page without leaving the screen. Phones open the page instead, because they cannot print a hidden frame. */
export function printDocument(path: string) {
  if (window.matchMedia("(pointer: coarse)").matches) return void window.open(path, "_blank");
  document.querySelector("iframe[data-print-frame]")?.remove();
  const frame = document.createElement("iframe");
  frame.dataset.printFrame = "";
  frame.title = "Document to print";
  frame.tabIndex = -1;
  frame.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden";
  frame.onload = () => {
    frame.contentWindow?.focus();
    frame.contentWindow?.print();
  };
  frame.src = path;
  document.body.append(frame);
}
