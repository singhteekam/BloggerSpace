import { Art } from "@/components/blog/blog-cover";

/** Sign in, sign up and the pages around them: the form, and on wide screens a drawing beside it. */
export function AuthShell({ children }: { children: React.ReactNode }) {
  return (
    <main className="grid min-h-[calc(100dvh-4rem)] lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      <div className="flex items-start justify-center px-4 py-10 sm:items-center sm:px-6 sm:py-14">
        <div className="w-full max-w-sm">{children}</div>
      </div>
      <div className="tint-teal relative hidden overflow-hidden bg-[var(--bg)] text-[var(--t)] lg:block">
        <p className="relative z-10 max-w-md px-12 pt-16 font-serif text-[2.5rem] font-semibold leading-[1.1] tracking-[-0.022em] xl:px-16">Write what you know. Read what you don&apos;t.</p>
        <Art art="study" tint="teal" whole className="!absolute inset-x-0 bottom-0 !aspect-[16/10]" />
      </div>
    </main>
  );
}
