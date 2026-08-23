import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowRight, ChefHat } from "lucide-react";

import { Button } from "@/components/ui/button";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Synexus RMS — Restaurant Management System" },
      {
        name: "description",
        content:
          "Synexus RMS unifies supplier procurement, inventory, recipe costing, POS, kitchen display and finance for multi-branch restaurants.",
      },
      { property: "og:title", content: "Synexus RMS — Restaurant Management System" },
      {
        property: "og:description",
        content:
          "Procurement, inventory, recipe costing, POS, kitchen and finance in one operator console.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Landing,
});

const PILLARS = [
  {
    title: "Supply to plate",
    body: "Requisitions, purchase orders, goods receiving with batch and expiry, and a stock ledger that reconciles every movement.",
  },
  {
    title: "True product cost",
    body: "Recipe bills of material with yields and loss, rolled up through packaging, labour and overhead into live margin.",
  },
  {
    title: "Service floor",
    body: "POS, table and floor management, kitchen display routing, delivery dispatch and settlement in one flow.",
  },
  {
    title: "Books that balance",
    body: "Every sale, receipt and write-off posts to the ledger, so cash, payables and profit stay accurate.",
  },
];

function Landing() {
  return (
    <div className="min-h-screen bg-background">
      <header className="mx-auto flex max-w-6xl items-center justify-between px-4 py-6 sm:px-8">
        <div className="flex items-center gap-2.5">
          <span className="flex size-9 items-center justify-center rounded-xl bg-gradient-brand shadow-soft">
            <ChefHat className="size-5 text-primary-foreground" />
          </span>
          <span className="font-display font-bold">Synexus RMS</span>
        </div>
        <Button asChild size="sm">
          <Link to="/auth">Sign in</Link>
        </Button>
      </header>

      <main>
        <section className="grid-noise relative overflow-hidden px-4 py-20 sm:px-8 sm:py-28">
          <div className="mx-auto max-w-3xl text-center">
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-primary">
              Restaurant operations platform
            </p>
            <h1 className="mt-5 font-display text-4xl font-extrabold leading-[1.08] sm:text-6xl">
              Run the whole kitchen economy from{" "}
              <span className="text-gradient-brand">one console</span>
            </h1>
            <p className="mx-auto mt-6 max-w-xl text-base leading-relaxed text-muted-foreground">
              Synexus RMS connects procurement, inventory, recipe costing, POS, kitchen
              display and accounting so every plate you sell has a known cost and a
              balanced ledger entry.
            </p>
            <div className="mt-9 flex flex-wrap justify-center gap-3">
              <Button asChild size="lg">
                <Link to="/auth">
                  Open the console
                  <ArrowRight className="size-4" />
                </Link>
              </Button>
            </div>
          </div>
        </section>

        <section className="mx-auto max-w-6xl px-4 pb-24 sm:px-8">
          <div className="grid gap-4 sm:grid-cols-2">
            {PILLARS.map((pillar) => (
              <article key={pillar.title} className="surface-card p-6">
                <h2 className="font-display text-lg font-bold">{pillar.title}</h2>
                <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
                  {pillar.body}
                </p>
              </article>
            ))}
          </div>
        </section>
      </main>

      <footer className="border-t border-border px-4 py-8 sm:px-8">
        <p className="mx-auto max-w-6xl text-xs text-muted-foreground">
          Synexus RMS · Multi-branch, role-based, fully audited.
        </p>
      </footer>
    </div>
  );
}
