import type { Metadata } from 'next';

import { RULES_SECTIONS } from '../../content/rules-and-regulations';

export const metadata: Metadata = {
  title: 'Rules and Regulations · Calyvia Wellness Center',
  description: 'Rules, client rights and terms of care at Calyvia Wellness Center.',
};

export default function TermsAndConditionsPage() {
  const [intro, ...sections] = RULES_SECTIONS;
  const introParagraphs = intro.paragraphs.filter((paragraph) => paragraph !== 'Rules and Regulations');

  return (
    <main className="mx-auto w-full max-w-3xl px-5 py-10 sm:py-14">
      <header className="border-b border-border pb-6">
        <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-primary">
          Calyvia Wellness Center
        </p>
        <h1 className="font-serif text-3xl font-bold text-foreground mt-2">Rules and Regulations</h1>
        <p className="text-sm text-muted-foreground mt-2">
          Terms and conditions of care for clients and families. Please read them in full before admission.
          Clients accept these rules when they are admitted.
        </p>
      </header>

      <section className="mt-6 space-y-3">
        {introParagraphs.map((paragraph) => (
          <p key={paragraph} className="text-sm leading-relaxed text-foreground">
            {paragraph}
          </p>
        ))}
      </section>

      <nav aria-label="Contents" className="mt-8 rounded-2xl border border-border bg-surface-subtle p-5">
        <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground mb-3">Contents</p>
        <ol className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-1.5 text-xs">
          {sections.map((section, index) => (
            <li key={section.title}>
              <a href={`#section-${index + 1}`} className="text-primary hover:underline">
                {section.title}
              </a>
            </li>
          ))}
        </ol>
      </nav>

      <div className="mt-10 space-y-10">
        {sections.map((section, index) => (
          <section key={section.title} id={`section-${index + 1}`} className="scroll-mt-6 space-y-3">
            <h2 className="font-serif text-lg font-bold text-foreground">{section.title}</h2>
            {section.paragraphs.map((paragraph) => (
              <p key={paragraph} className="text-sm leading-relaxed text-foreground">
                {paragraph}
              </p>
            ))}
          </section>
        ))}
      </div>

      <footer className="mt-12 border-t border-border pt-6 text-[11px] text-muted-foreground">
        <p className="font-semibold text-foreground">Calyvia Wellness Center</p>
        <p className="mt-1">Ruiru, Mugutha · +254 700 534 306 · calyviawellness@gmail.com · calyviawellness.co.ke</p>
      </footer>
    </main>
  );
}
