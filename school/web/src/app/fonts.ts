import { Anek_Latin, Noto_Sans } from "next/font/google";

const body = Noto_Sans({ subsets: ["latin", "latin-ext"], variable: "--font-body", display: "swap" });
const display = Anek_Latin({ subsets: ["latin", "latin-ext"], variable: "--font-display", display: "swap" });

export const fontVariables = `${body.variable} ${display.variable}`;
