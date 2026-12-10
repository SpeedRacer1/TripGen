import React from 'react';

export type TrustPageId = 'ABOUT' | 'FAQ' | 'PRIVACY';

interface TrustPagesViewProps {
  activePage: TrustPageId;
  onSelectPage: (page: TrustPageId) => void;
  onBackToPlanner: () => void;
}

const CONTACT_EMAIL = 'hello@tripgen.ai';

export const TrustPagesView: React.FC<TrustPagesViewProps> = ({
  activePage,
  onSelectPage,
  onBackToPlanner,
}) => {
  const tabs: { id: TrustPageId; label: string }[] = [
    { id: 'ABOUT', label: 'About' },
    { id: 'FAQ', label: 'FAQ' },
    { id: 'PRIVACY', label: 'Privacy & Terms' },
  ];

  return (
    <div className="max-w-3xl mx-auto animate-fade-in-up space-y-6">
      {/* Top Bar: Back + Page Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBackToPlanner}
          className="min-h-[44px] px-4 py-2 rounded-full bg-paper-card border border-leaf-rule hover:border-matcha-deep text-xs font-semibold text-ink-900 inline-flex items-center gap-1.5 transition-colors"
        >
          <span aria-hidden="true">←</span>
          <span>Back to Planner</span>
        </button>

        <div
          role="tablist"
          aria-label="TripGen information pages"
          className="inline-flex items-center rounded-full bg-paper-card border border-leaf-rule p-1 gap-1"
        >
          {tabs.map((tab) => {
            const active = activePage === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => onSelectPage(tab.id)}
                className={`min-h-[44px] px-4 py-2 rounded-full text-xs font-semibold transition-colors ${
                  active
                    ? 'bg-matcha-deep text-white shadow-xs'
                    : 'text-ink-muted hover:text-ink-900 hover:bg-matcha-inset/60'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* ABOUT */}
      {activePage === 'ABOUT' && (
        <article className="bg-paper-card rounded-3xl border border-leaf-rule shadow-[0_14px_34px_-22px_rgba(16,26,18,0.18)] overflow-hidden">
          <div className="bg-matcha-deep text-white px-6 py-3.5 flex items-center justify-between gap-3">
            <span className="font-mono text-[11px] font-semibold uppercase tracking-[0.16em] text-acid-mint">
              ABOUT TRIPGEN
            </span>
            <span className="font-mono text-[10px] uppercase tracking-[0.14em] px-2.5 py-1 rounded-full bg-white/15 text-white">
              BETA
            </span>
          </div>

          <div className="p-6 sm:p-8 space-y-5">
            <h1 className="text-2xl sm:text-3xl font-sans font-semibold tracking-tight text-ink-900 leading-tight">
              Thoughtful multi-city itineraries, without the tab overload.
            </h1>

            <p className="text-sm sm:text-base text-ink-700 leading-relaxed">
              TripGen turns a destination, your travel dates, and your preferred pace into a realistic, day-by-day itinerary — grounded in real places, neighborhood geography, and walking cadence.
            </p>

            <p className="text-sm sm:text-base text-ink-700 leading-relaxed">
              Whether you are splitting a week across Lisbon &amp; Porto or planning a first trip to Japan, TripGen handles the logistics and day balance so you can focus on pinning favorites, swapping stops, and sharing the route with travel companions.
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
              <div className="rounded-2xl bg-cream-canvas border border-leaf-rule p-4">
                <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-matcha-deep font-semibold">
                  MULTI-CITY READY
                </p>
                <p className="text-xs sm:text-sm text-ink-700 mt-1 leading-relaxed">
                  Combine cities and balance days across stops in one continuous route.
                </p>
              </div>
              <div className="rounded-2xl bg-cream-canvas border border-leaf-rule p-4">
                <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-matcha-deep font-semibold">
                  EASY TO TAILOR
                </p>
                <p className="text-xs sm:text-sm text-ink-700 mt-1 leading-relaxed">
                  Swap individual stops for 3 local alternatives or refine the whole pace.
                </p>
              </div>
              <div className="rounded-2xl bg-cream-canvas border border-leaf-rule p-4">
                <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-matcha-deep font-semibold">
                  BUILT FOR SHARING
                </p>
                <p className="text-xs sm:text-sm text-ink-700 mt-1 leading-relaxed">
                  Send a live itinerary link to friends or remix a shared route into your own.
                </p>
              </div>
            </div>

            <div className="pt-4 border-t border-dashed border-leaf-rule flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-ink-muted font-semibold">
                  GET IN TOUCH
                </p>
                <a
                  href={`mailto:${CONTACT_EMAIL}`}
                  className="inline-block mt-1 text-sm font-semibold text-matcha-deep hover:text-matcha-hover underline underline-offset-4"
                >
                  {CONTACT_EMAIL}
                </a>
              </div>
              <button
                type="button"
                onClick={() => onSelectPage('FAQ')}
                className="min-h-[44px] px-4 py-2 rounded-full bg-matcha-inset hover:bg-acid-mint text-xs font-semibold text-ink-900 transition-colors self-start sm:self-auto"
              >
                Read FAQ →
              </button>
            </div>
          </div>
        </article>
      )}

      {/* FAQ */}
      {activePage === 'FAQ' && (
        <article className="bg-paper-card rounded-3xl border border-leaf-rule shadow-[0_14px_34px_-22px_rgba(16,26,18,0.18)] overflow-hidden">
          <div className="bg-matcha-deep text-white px-6 py-3.5 flex items-center justify-between gap-3">
            <span className="font-mono text-[11px] font-semibold uppercase tracking-[0.16em] text-acid-mint">
              FREQUENTLY ASKED QUESTIONS
            </span>
            <span className="font-mono text-[10px] uppercase tracking-[0.14em] px-2.5 py-1 rounded-full bg-white/15 text-white">
              FREE BETA
            </span>
          </div>

          <div className="p-6 sm:p-8 space-y-5">
            <h1 className="text-2xl sm:text-3xl font-sans font-semibold tracking-tight text-ink-900 leading-tight">
              Frequently Asked Questions
            </h1>

            <div className="divide-y divide-leaf-rule">
              <section className="pb-5 space-y-1.5">
                <h2 className="text-base sm:text-lg font-sans font-semibold text-ink-900">
                  Is TripGen free?
                </h2>
                <p className="text-sm text-ink-700 leading-relaxed">
                  Yes — TripGen is free during Beta. You can generate a route immediately as a guest, and create a free account to save itineraries across devices, share live links, and plan additional trips.
                </p>
              </section>

              <section className="py-5 space-y-1.5">
                <h2 className="text-base sm:text-lg font-sans font-semibold text-ink-900">
                  Can I plan multi-city trips?
                </h2>
                <p className="text-sm text-ink-700 leading-relaxed">
                  Yes. Tap <strong>+ Add city</strong> in the planner to combine two or more cities, choose your overall dates, and adjust how many days you spend in each stop.
                </p>
              </section>

              <section className="py-5 space-y-1.5">
                <h2 className="text-base sm:text-lg font-sans font-semibold text-ink-900">
                  How does TripGen prevent hallucinated or closed places?
                </h2>
                <p className="text-sm text-ink-700 leading-relaxed">
                  TripGen grounds generated stops against real Google Places data for verified locations, coordinates, and ratings, and groups each day by neighborhood so walking routes stay realistic.
                </p>
              </section>

              <section className="py-5 space-y-1.5">
                <h2 className="text-base sm:text-lg font-sans font-semibold text-ink-900">
                  How is TripGen different from asking ChatGPT for an itinerary?
                </h2>
                <p className="text-sm text-ink-700 leading-relaxed">
                  Instead of a static wall of text, TripGen builds a structured day-by-day itinerary with verified places on an interactive map, one-tap stop swapping for 3 local alternatives, booking PDF import, Excel export, and shareable links friends can remix.
                </p>
              </section>

              <section className="py-5 space-y-1.5">
                <h2 className="text-base sm:text-lg font-sans font-semibold text-ink-900">
                  Can I edit an itinerary after it is generated?
                </h2>
                <p className="text-sm text-ink-700 leading-relaxed">
                  Every stop can be pinned or swapped for 3 tailored alternatives, and you can use <strong>Refine Itinerary</strong> to adjust the pace, budget, neighborhood focus, or dietary preferences.
                </p>
              </section>

              <section className="py-5 space-y-1.5">
                <h2 className="text-base sm:text-lg font-sans font-semibold text-ink-900">
                  How do Booking Import and WhatsApp planning work?
                </h2>
                <p className="text-sm text-ink-700 leading-relaxed">
                  Use <strong>Import booking</strong> to upload a flight or hotel PDF/screenshot (or paste confirmation text) so your cities and dates pre-fill automatically. You can also message TripGen on WhatsApp to build a route by text.
                </p>
              </section>

              <section className="py-5 space-y-1.5">
                <h2 className="text-base sm:text-lg font-sans font-semibold text-ink-900">
                  Can I share or export my itinerary?
                </h2>
                <p className="text-sm text-ink-700 leading-relaxed">
                  Yes. Click <strong>Share Itinerary</strong> to create a live link friends can view or remix into their own trip, or export your schedule to Excel (<code>.xlsx</code>).
                </p>
              </section>

              <section className="pt-5 space-y-1.5">
                <h2 className="text-base sm:text-lg font-sans font-semibold text-ink-900">
                  How is my booking PDF or travel data handled?
                </h2>
                <p className="text-sm text-ink-700 leading-relaxed">
                  Uploaded booking files are read transiently in memory to extract your dates and cities and are never stored. Read the full details on our{' '}
                  <button
                    type="button"
                    onClick={() => onSelectPage('PRIVACY')}
                    className="font-semibold text-matcha-deep hover:text-matcha-hover underline underline-offset-4"
                  >
                    Privacy &amp; Terms
                  </button>{' '}
                  page, or email{' '}
                  <a
                    href={`mailto:${CONTACT_EMAIL}`}
                    className="font-semibold text-matcha-deep hover:text-matcha-hover underline underline-offset-4"
                  >
                    {CONTACT_EMAIL}
                  </a>
                  .
                </p>
              </section>
            </div>
          </div>
        </article>
      )}

      {/* PRIVACY & TERMS */}
      {activePage === 'PRIVACY' && (
        <article className="bg-paper-card rounded-3xl border border-leaf-rule shadow-[0_14px_34px_-22px_rgba(16,26,18,0.18)] overflow-hidden">
          <div className="bg-matcha-deep text-white px-6 py-3.5 flex items-center justify-between gap-3">
            <span className="font-mono text-[11px] font-semibold uppercase tracking-[0.16em] text-acid-mint">
              PRIVACY &amp; TERMS
            </span>
            <span className="font-mono text-[10px] uppercase tracking-[0.14em] px-2.5 py-1 rounded-full bg-white/15 text-white">
              PLAIN ENGLISH
            </span>
          </div>

          <div className="p-6 sm:p-8 space-y-6">
            <div className="space-y-2">
              <h1 className="text-2xl sm:text-3xl font-sans font-semibold tracking-tight text-ink-900">
                Your trips and bookings belong to you.
              </h1>
              <p className="text-sm text-ink-700 leading-relaxed">
                Here is a plain-English summary of what TripGen stores, what it never keeps, and the basic terms for using Beta.
              </p>
            </div>

            {/* Data & Privacy Commitments */}
            <section className="space-y-3">
              <h2 className="font-mono text-[11px] font-semibold uppercase tracking-[0.14em] text-matcha-deep">
                PRIVACY &amp; DATA HANDLING
              </h2>

              <ul className="space-y-3 text-sm text-ink-700 leading-relaxed">
                <li className="rounded-2xl bg-cream-canvas border border-leaf-rule p-4">
                  <p className="font-semibold text-ink-900">Flight &amp; Hotel PDFs Are Never Stored</p>
                  <p className="mt-1">
                    When you upload a booking PDF, screenshot, or confirmation email, it is sent over encrypted HTTPS and processed transiently in memory (via Google&rsquo;s Gemini API) solely to extract cities, dates, and hotel/flight timing. Files are discarded immediately after parsing and are never written to our database or file storage.
                  </p>
                  <p className="mt-1.5 text-xs text-ink-muted">
                    Tip: You are welcome to crop out or blur confirmation codes or loyalty numbers — we only need cities and dates.
                  </p>
                </li>

                <li className="rounded-2xl bg-cream-canvas border border-leaf-rule p-4">
                  <p className="font-semibold text-ink-900">Never Sold &amp; Not Used to Train Our Models</p>
                  <p className="mt-1">
                    TripGen never sells your personal information, travel plans, or uploads to advertisers or third parties, and does not use your saved trips, journals, or uploaded bookings to train our own AI models.
                  </p>
                </li>

                <li className="rounded-2xl bg-cream-canvas border border-leaf-rule p-4">
                  <p className="font-semibold text-ink-900">What Is Stored in Your Account</p>
                  <p className="mt-1">
                    If you create an account, your saved itineraries, travel preferences, and journal entries/photos are stored privately under your Firebase account so they sync across devices.
                  </p>
                </li>

                <li className="rounded-2xl bg-cream-canvas border border-leaf-rule p-4">
                  <p className="font-semibold text-ink-900">Shared Trip Links</p>
                  <p className="mt-1">
                    When you click <strong>Share</strong>, TripGen creates a read-only public snapshot accessible to anyone with that link. Only share links for trips you are comfortable making viewable by link.
                  </p>
                </li>
              </ul>
            </section>

            {/* Terms of Use */}
            <section className="pt-5 border-t border-dashed border-leaf-rule space-y-3">
              <h2 className="font-mono text-[11px] font-semibold uppercase tracking-[0.14em] text-matcha-deep">
                BETA TERMS OF USE
              </h2>
              <ul className="space-y-2 text-sm text-ink-700 leading-relaxed list-disc pl-5">
                <li>
                  TripGen is provided on an &ldquo;as is&rdquo; basis during Beta and may evolve as we improve the planner.
                </li>
                <li>
                  AI-generated itineraries, opening hours, transit notes, and price estimates are for planning guidance — please verify reservations, opening hours, visas, and travel advisories directly with airlines, hotels, and venues.
                </li>
                <li>
                  You retain ownership of the saved trips and journal content you create on TripGen.
                </li>
              </ul>
            </section>

            {/* Deletion & Contact */}
            <div className="pt-4 border-t border-dashed border-leaf-rule flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <p className="text-xs sm:text-sm text-ink-muted">
                Questions or want your account and saved data deleted? Email{' '}
                <a
                  href={`mailto:${CONTACT_EMAIL}`}
                  className="font-semibold text-matcha-deep hover:text-matcha-hover underline underline-offset-4"
                >
                  {CONTACT_EMAIL}
                </a>{' '}
                and we will take care of it promptly.
              </p>
            </div>
          </div>
        </article>
      )}
    </div>
  );
};
