export default function PrintLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <main className="mx-auto w-full max-w-[56rem] bg-card px-4 py-6 text-card-foreground sm:px-8">{children}</main>;
}
