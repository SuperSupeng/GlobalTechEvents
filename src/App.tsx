import React, { useState, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { Loader2, MessageCircle, Rss } from 'lucide-react';
import { TechEvent, ViewMode } from './types';
import { useEvents, useLocations } from './hooks/useEvents';
import { isIsolatedPreview, isPreviewDestination, previewNotice } from './config/preview';
import { EventRows, HomeLead } from './components/EventRows';
import './components/eventRows.css';
import { featuredGuides, groupEventGuides, selectActiveEvents } from './utils/eventSchedule';
import Calendar from './components/Calendar';
import WeekView from './components/WeekView';
import ListView from './components/ListView';
import EventDetail from './components/EventDetail';
import FilterPanel from './components/FilterPanel';
import Footer from './components/Footer';
import Toast from './components/Toast';
import PrivacyPolicy from './pages/PrivacyPolicy';
import TermsOfService from './pages/TermsOfService';
import Resources from './pages/Resources';
import SEOEventPage from './pages/SEOEventPage';
import EventsHubPage from './pages/EventsHubPage';
import ForAgentsPage from './pages/ForAgentsPage';
import GuidesIndexPage from './pages/GuidesIndexPage';
import GuidePage from './pages/GuidePage';
import AuthorPage from './pages/AuthorPage';
import NotFoundPage from './pages/NotFoundPage';
import AppShell from './components/AppShell';
import { getGuideBySlug, listGuides } from './content/guides';
import { getAuthorBySlug } from './content/authors';
import { resolveAppRoute, type AppPage } from './routing/resolveAppRoute';
import { ALL_SEO_EVENT_PAGES, type SEOEventPageData } from './data/seoEventPages';
import QuickFilters from './components/QuickFilters';
import FeaturedEvents from './components/FeaturedEvents';
import SubscribeModal from './components/SubscribeModal';
import { useToast } from './hooks/useToast';
import CalendarDownloadProof from './components/CalendarDownloadProof';
import { WHATSAPP_GROUP_URL } from './config/constants';
import { trackOutboundClick } from './utils/analytics';
import { SPA_SHELL_ROUTES, SITE_ORIGIN } from './seo/shellCanonicals';
import { getHomeSEO, updateMetaTags } from './utils/seo';

const App: React.FC = () => {
  const initialRoute = resolveAppRoute(window.location.pathname);

  const [viewMode, setViewMode] = useState<ViewMode>('month');
  const [searchQuery, setSearchQuery] = useState('');
  const [tagFilter, setTagFilter] = useState<string>('');
  const [formatFilter, setFormatFilter] = useState('all');
  const [locationFilter, setLocationFilter] = useState<string>('all');
  const [selectedEvent, setSelectedEvent] = useState<TechEvent | null>(null);
  const [currentPage, setCurrentPage] = useState<AppPage>(initialRoute.page);
  const [seoEventPage, setSeoEventPage] = useState<SEOEventPageData | null>(
    initialRoute.page === 'seoEvent' ? initialRoute.seoEventPage : null,
  );
  const [guideSlug, setGuideSlug] = useState<string | null>(initialRoute.page === 'guide' ? initialRoute.slug : null);
  const [authorSlug, setAuthorSlug] = useState<string | null>(initialRoute.page === 'author' ? initialRoute.slug : null);
  const [showSubscribeModal, setShowSubscribeModal] = useState(false);

  const { toasts, removeToast, success } = useToast();
  const [destination, setDestination] = useState(() => ({ hash: location.hash }));

  React.useLayoutEffect(() => {
    const target = destination.hash && document.getElementById(destination.hash.slice(1));
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
    document.getElementById('app-scroll')?.scrollTo(0, 0);
    if (target) {
      target.scrollIntoView({ behavior: 'instant', block: 'start' });
      target.focus({ preventScroll: true });
    }
  }, [destination]);

  const applyRoute = (pathname: string) => {
    setDestination({ hash: location.hash });
    if (location.hash === '#calendar') setViewMode('month');
    setShowSubscribeModal(false);
    setSelectedEvent(null);
    const next = resolveAppRoute(pathname);
    setCurrentPage(next.page);
    setSeoEventPage(next.page === 'seoEvent' ? next.seoEventPage : null);
    setGuideSlug(next.page === 'guide' ? next.slug : null);
    setAuthorSlug(next.page === 'author' ? next.slug : null);
  };

  const navigateToPath = (pathname: string, title?: string) => {
    if (location.pathname + location.hash !== pathname) window.history.pushState({}, '', pathname);
    applyRoute(location.pathname);
    if (title) document.title = title;
  };

  const navigateToPrivacy = () => {
    navigateToPath('/privacy', 'Privacy Policy - GlobalTechEvents');
  };

  const navigateToTerms = () => {
    navigateToPath('/terms', 'Terms of Service - GlobalTechEvents');
  };

  const navigateToHome = () => {
    navigateToPath('/', getHomeSEO().title);
  };

  const navigateToHomeAndScrollToCalendar = () => navigateToPath('/#calendar');
  const navigateToSubmit = () => navigateToPath('/events#submit-event-form');
  const navigateToNewsletter = () => navigateToPath('/events#newsletter-form');

  const navigateToResources = () => {
    navigateToPath('/resources', 'Resources for tracking major tech events | GlobalTechEvents');
  };

  const navigateToEventsHub = () => {
    navigateToPath('/events');
  };

  const navigateToGuides = () => {
    navigateToPath('/guides', 'Guides | GlobalTechEvents');
  };

  const navigateToHref = (href: string) => {
    if (isIsolatedPreview && !isPreviewDestination(href)) return previewNotice();
    if (!href.startsWith('/')) {
      if (isIsolatedPreview) return previewNotice();
      window.open(href, '_blank', 'noopener,noreferrer');
      return;
    }
    const path = href.split(/[?#]/)[0] || '/';
    if (resolveAppRoute(path).page === 'notFound') {
      window.location.assign(href);
      return;
    }
    if (path === '/') {
      navigateToHomeAndScrollToCalendar();
      return;
    }
    navigateToPath(href);
  };

  const applyExploreChip = (term: string) => {
    if (term === 'Featured') {
      setTagFilter('Featured');
      setSearchQuery('');
    } else {
      setSearchQuery(term);
      setTagFilter('');
    }
    setFormatFilter('all');
    setLocationFilter('all');
  };

  const openWhatsApp = (ctaLabel: string, pageType: string) => {
    if (isIsolatedPreview) return previewNotice();
    trackOutboundClick({
      sourcePage: window.location.pathname,
      pageType,
      targetUrl: WHATSAPP_GROUP_URL,
      ctaLabel,
    });
    window.open(WHATSAPP_GROUP_URL, '_blank', 'noopener,noreferrer');
  };

  const {
    data: events = [],
    isLoading: eventsLoading,
    isFetching: eventsFetching,
    error: eventsError,
  } = useEvents({
    search: searchQuery,
    tag: tagFilter || undefined,
    format: formatFilter as any,
    location: locationFilter,
  });

  const { data: allLocations = [] } = useLocations();

  // React Query can serve cached rows across a start or end boundary.
  const [now, setNow] = useState(Date.now);
  React.useEffect(() => {
    const time = Date.now();
    // Venue midnights include half- and quarter-hour offsets. Also refresh at
    // each precise boundary, including catalog-only entries on the directory.
    const quarter = 15 * 60_000;
    let next = time + quarter - time % quarter;
    for (const event of [...events, ...ALL_SEO_EVENT_PAGES]) {
      if (!event.startTime || !event.endTime || event.isWholeDayPlaceholder) continue;
      const start = Date.parse(event.startTime);
      const end = Date.parse(event.endTime) + 1;
      if (start > time) next = Math.min(next, start);
      if (end > time) next = Math.min(next, end);
    }
    const refresh = () => setNow(Date.now());
    const timer = window.setTimeout(refresh, next - time);
    window.addEventListener('focus', refresh);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('focus', refresh);
    };
  }, [events, now]);
  const filteredEvents = useMemo(
    () => selectActiveEvents(events, now, tagFilter === 'Featured'),
    [events, now, tagFilter],
  );

  const upcoming = useMemo(() => groupEventGuides(ALL_SEO_EVENT_PAGES, now).upcoming, [now]);
  const picks = useMemo(() => featuredGuides(upcoming, now), [upcoming, now]);

  React.useEffect(() => {
    const previous = history.scrollRestoration;
    history.scrollRestoration = 'manual';
    const handlePopState = () => applyRoute(window.location.pathname);
    const handleLink = (event: MouseEvent) => {
      if (event.defaultPrevented || event.button || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
      const link = event.target instanceof Element && event.target.closest('a[href]');
      if (!(link instanceof HTMLAnchorElement) || link.target || link.hasAttribute('download')) return;
      const url = new URL(link.href);
      if (url.hash && !['#calendar', '#submit-event-form', '#newsletter-form'].includes(url.hash)) return;
      if (url.origin !== location.origin || url.search || resolveAppRoute(url.pathname).page === 'notFound') return;
      event.preventDefault();
      navigateToPath(url.pathname + url.hash);
    };
    window.addEventListener('popstate', handlePopState);
    document.addEventListener('click', handleLink);
    return () => {
      history.scrollRestoration = previous;
      window.removeEventListener('popstate', handlePopState);
      document.removeEventListener('click', handleLink);
    };
  }, []);

  React.useEffect(() => {
    if (currentPage === 'notFound') {
      document.title = 'Page not found | GlobalTechEvents';
      document.querySelector('link[rel="canonical"]')?.remove();
      return;
    }
    if (currentPage === 'home') {
      updateMetaTags(getHomeSEO());
      return;
    }
    const route = currentPage === 'eventsHub' ? {
      title: 'Tech events directory | GlobalTechEvents',
      description: 'Directory of major tech event guides. Open a conference for dates and location, then confirm registration on the official site.',
      href: `${SITE_ORIGIN}/events`,
    } : SPA_SHELL_ROUTES.find(item => item.path === `/${currentPage}`);
    if (route) {
      updateMetaTags({
        title: route.title, description: route.description, keywords: '',
        ogTitle: route.title, ogDescription: route.description, twitterCard: 'summary', canonicalUrl: route.href,
      });
    }
  }, [currentPage]);

  if (currentPage === 'privacy') {
    return <PrivacyPolicy onBack={navigateToHome} />;
  }

  if (currentPage === 'terms') {
    return <TermsOfService onBack={navigateToHome} />;
  }

  if (currentPage === 'resources') {
    return <Resources onBack={navigateToHome} />;
  }

  const shellNav = {
    onHomeClick: navigateToHome,
    onExploreClick: navigateToHomeAndScrollToCalendar,
    onResourcesClick: navigateToResources,
    onSubmitClick: navigateToSubmit,
    onEventsHubClick: navigateToEventsHub,
    onGuidesClick: navigateToGuides,
  };

  if (currentPage === 'notFound') {
    return (
      <AppShell {...shellNav}>
        <NotFoundPage />
      </AppShell>
    );
  }

  if (currentPage === 'forAgents') {
    return (
      <AppShell {...shellNav}>
        <ForAgentsPage />
        <Footer
          onCalendarClick={navigateToHomeAndScrollToCalendar}
          onEventsClick={navigateToEventsHub}
          onGuidesClick={navigateToGuides}
          onNewsletterClick={navigateToNewsletter}
          onSubmitClick={navigateToSubmit}
          onWhatsAppClick={() => openWhatsApp('Footer WhatsApp', 'for_agents')}
          onPrivacyClick={navigateToPrivacy}
          onTermsClick={navigateToTerms}
        />
        <Toast toasts={toasts} onRemove={removeToast} />
      </AppShell>
    );
  }

  if (currentPage === 'eventsHub') {
    return (
      <AppShell {...shellNav}>
        <EventsHubPage onToast={success} now={now} />
        <Footer
          onCalendarClick={navigateToHomeAndScrollToCalendar}
          onEventsClick={navigateToEventsHub}
          onGuidesClick={navigateToGuides}
          onNewsletterClick={navigateToNewsletter}
          onSubmitClick={navigateToSubmit}
          onWhatsAppClick={() => openWhatsApp('Footer WhatsApp', 'events_hub')}
          onPrivacyClick={navigateToPrivacy}
          onTermsClick={navigateToTerms}
        />
        <Toast toasts={toasts} onRemove={removeToast} />
      </AppShell>
    );
  }

  if (currentPage === 'seoEvent' && seoEventPage) {
    return <SEOEventPage page={seoEventPage} onBackHome={navigateToHome} onToast={success} />;
  }

  if (currentPage === 'guidesIndex' || currentPage === 'guide' || currentPage === 'author') {
    const activeGuide = guideSlug ? getGuideBySlug(guideSlug) ?? null : null;
    const activeAuthor = authorSlug ? getAuthorBySlug(authorSlug) ?? null : null;
    return (
      <AppShell {...shellNav}>
        {currentPage === 'guidesIndex' ? (
          <GuidesIndexPage guides={listGuides()} onOpenGuide={(slug) => navigateToPath(`/guides/${slug}`)} />
        ) : currentPage === 'author' ? (
          <AuthorPage author={activeAuthor} slug={authorSlug ?? ''} onNavigate={navigateToHref} />
        ) : (
          <GuidePage guide={activeGuide} slug={guideSlug ?? ''} onNavigate={navigateToHref} />
        )}
        <Footer
          onCalendarClick={navigateToHomeAndScrollToCalendar}
          onEventsClick={navigateToEventsHub}
          onGuidesClick={navigateToGuides}
          onNewsletterClick={navigateToNewsletter}
          onSubmitClick={navigateToSubmit}
          onWhatsAppClick={() =>
            openWhatsApp(
              'Footer WhatsApp',
              currentPage === 'guidesIndex' ? 'guides_index' : currentPage === 'author' ? 'author' : 'guide',
            )
          }
          onPrivacyClick={navigateToPrivacy}
          onTermsClick={navigateToTerms}
        />
        <Toast toasts={toasts} onRemove={removeToast} />
      </AppShell>
    );
  }

  return (
    <AppShell
      {...shellNav}
      background={<div className="calendar-sky" aria-hidden="true" />}
    >
      <main className="relative z-10">
        <section className="calendar-hero">
          <div>
            <p className="hero-kicker">
              <span aria-hidden="true" />{isIsolatedPreview ? 'Isolated preview · Local event guides' : 'Global calendar · 2027'}
            </p>
            <h1 className="hero-title font-serif">
              The 2027 global tech events calendar — <em>subscribe once</em>
            </h1>
            <HomeLead items={picks} />
            <div className="hero-actions">
              <button onClick={() => setShowSubscribeModal(true)} className="btn-primary">
                <Rss size={16} /> Subscribe to the 2027 calendar
              </button>
              <span>Free · Auto-updates</span>
              <a href="/events" className="btn-secondary">Browse all upcoming 2027 events</a>
            </div>
            {!isIsolatedPreview && <CalendarDownloadProof className="mt-4 text-sm text-white/80" />}
          </div>
          <div className="next-events">
            <h2>Next on the calendar</h2>
            {upcoming.length ? <EventRows items={upcoming.slice(0, 3)} compact /> : <p>No upcoming dates listed.</p>}
          </div>
          <div className="hero-more">
            <button onClick={() => openWhatsApp('Hero Join WhatsApp', 'home')} className="flex items-center gap-2">
              <MessageCircle size={16} /> Join WhatsApp
            </button>
            <a href="/for-agents" className="underline underline-offset-4">Copy an agent prompt</a>
          </div>
        </section>

        <div id="calendar" tabIndex={-1} className="relative z-20 content-section !mt-0 !pt-8 scroll-mt-4 max-w-7xl mx-auto px-4 sm:px-6 pb-32 sm:pb-40">
          {!searchQuery && !tagFilter && locationFilter === 'all' && formatFilter === 'all' && (
            <FeaturedEvents events={filteredEvents} now={now} preview={isIsolatedPreview} onEventClick={setSelectedEvent} />
          )}
          {isIsolatedPreview ? (
            <p className="text-white/90 text-sm mb-4">
              Isolated preview · These guides show verified local dates. Live data is disabled.{' '}
              <a href="/events" className="underline text-primary-light">Browse the event directory</a>
            </p>
          ) : <QuickFilters
            onFilterClick={(searchTerm) => {
              setSearchQuery(searchTerm);
              setTagFilter('');
            }}
            onTagFilterClick={(tag) => {
              setTagFilter(tag);
              setSearchQuery('');
            }}
          />}

          {!isIsolatedPreview && <FilterPanel
            searchQuery={searchQuery}
            onSearchChange={(q) => {
              setSearchQuery(q);
              setTagFilter('');
            }}
            formatFilter={formatFilter}
            onFormatChange={setFormatFilter}
            locationFilter={locationFilter}
            onLocationChange={setLocationFilter}
            allLocations={allLocations}
            viewMode={viewMode}
            onViewModeChange={setViewMode}
            onClearFilters={() => {
              setSearchQuery('');
              setTagFilter('');
              setFormatFilter('all');
              setLocationFilter('all');
            }}
          />}

          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between mb-8 sm:mb-10">
            <div className="text-white/70 text-sm">
              {filteredEvents.length > 0 && <span>{filteredEvents.length} events found</span>}
            </div>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
              {!isIsolatedPreview && <CalendarDownloadProof className="text-sm text-white/70 sm:text-right" />}
              <button
                onClick={() => setShowSubscribeModal(true)}
                className="flex items-center gap-2 px-5 py-2.5 bg-primary/10 hover:bg-primary/20 border border-primary/20 hover:border-primary/40 rounded-full text-primary-light hover:text-white transition-all text-sm font-medium"
              >
                <Rss size={16} />
                Subscribe to Calendar
              </button>
              <button
                type="button"
                onClick={() => openWhatsApp('Calendar row Join WhatsApp', 'home')}
                className="flex items-center gap-2 px-4 py-2.5 rounded-full border border-white/15 bg-white/5 hover:bg-white/10 text-white/80 hover:text-white transition-all text-sm font-medium"
              >
                <MessageCircle size={16} />
                Join WhatsApp
              </button>
            </div>
          </div>

          {!isIsolatedPreview && <div className="min-h-[300px] sm:min-h-[500px] relative">
            {eventsLoading && !events.length ? (
              <div className="flex flex-col items-center justify-center py-20">
                <Loader2 size={48} className="animate-spin text-primary mb-4" />
                <p className="text-white/75 text-sm">Loading events...</p>
              </div>
            ) : eventsError ? (
              <div className="flex flex-col items-center justify-center py-20">
                <div className="text-red-400 mb-4">⚠️ Failed to load events</div>
                <p className="text-white/75 text-sm">Please check your internet connection and try again.</p>
              </div>
            ) : (
              <>
                {eventsFetching && events.length > 0 && (
                  <div className="absolute top-4 right-4 z-10 flex items-center gap-2 bg-[#0a0a0a]/90 border border-white/10 rounded-full px-4 py-2 backdrop-blur-xl">
                    <Loader2 size={16} className="animate-spin text-primary" />
                    <span className="text-white/80 text-xs font-medium">Updating...</span>
                  </div>
                )}

                <AnimatePresence mode="wait">
                  {viewMode === 'month' ? (
                    <motion.div key="month-view" initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -20 }} transition={{ duration: 0.3 }}>
                      <Calendar events={filteredEvents} onEventClick={setSelectedEvent} onQuickFilter={applyExploreChip} />
                    </motion.div>
                  ) : viewMode === 'week' ? (
                    <motion.div key="week-view" initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -20 }} transition={{ duration: 0.3 }}>
                      <WeekView events={filteredEvents} onQuickFilter={applyExploreChip} />
                    </motion.div>
                  ) : (
                    <motion.div key="list-view" initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -20 }} transition={{ duration: 0.3 }}>
                      <ListView
                        events={filteredEvents}
                        onEventClick={setSelectedEvent}
                        searchQuery={searchQuery}
                        onQuickFilter={applyExploreChip}
                        onReset={() => {
                          setSearchQuery('');
                          setTagFilter('');
                          setFormatFilter('all');
                          setLocationFilter('all');
                        }}
                      />
                    </motion.div>
                  )}
                </AnimatePresence>
              </>
            )}
          </div>}
        </div>
      </main>

      <Footer
        onCalendarClick={navigateToHomeAndScrollToCalendar}
        onEventsClick={navigateToEventsHub}
        onGuidesClick={navigateToGuides}
        onNewsletterClick={navigateToNewsletter}
        onSubmitClick={navigateToSubmit}
        onWhatsAppClick={() => openWhatsApp('Footer WhatsApp', 'home')}
        onPrivacyClick={navigateToPrivacy}
        onTermsClick={navigateToTerms}
      />

      {createPortal(<EventDetail event={selectedEvent} onClose={() => setSelectedEvent(null)} onToast={success} />, document.body)}

      {createPortal(
        <SubscribeModal
          isOpen={showSubscribeModal}
          onClose={() => setShowSubscribeModal(false)}
          onToast={success}
          formatFilter={formatFilter}
          locationFilter={locationFilter}
        />,
        document.body,
      )}

      <Toast toasts={toasts} onRemove={removeToast} />
    </AppShell>
  );
};

export default App;
