import React, { useState, useMemo, useRef } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { ShaderGradientCanvas, ShaderGradient } from 'shadergradient';
import { ChevronDown, Loader2, MessageCircle, Rss } from 'lucide-react';
import { TechEvent, ViewMode } from './types';
import { useEvents, useLocations } from './hooks/useEvents';
import { isCatalogPreview } from './api/events';
import { selectActiveEvents } from './utils/eventSchedule';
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
import type { SEOEventPageData } from './data/seoEventPages';
import QuickFilters from './components/QuickFilters';
import FeaturedEvents from './components/FeaturedEvents';
import SubscribeModal from './components/SubscribeModal';
import { useToast } from './hooks/useToast';
import CalendarDownloadProof from './components/CalendarDownloadProof';
import { WHATSAPP_GROUP_URL } from './config/constants';
import { trackOutboundClick } from './utils/analytics';
import { canonicalHrefForPath, HOME_CANONICAL_HREF } from './seo/shellCanonicals';
import { getHomeSEO, setCanonicalUrl, updateMetaTags } from './utils/seo';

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
  const calendarRef = useRef<HTMLDivElement>(null);

  const scrollToCalendar = () => {
    calendarRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    setViewMode('month');
  };

  const applyRoute = (pathname: string) => {
    const next = resolveAppRoute(pathname);
    setCurrentPage(next.page);
    setSeoEventPage(next.page === 'seoEvent' ? next.seoEventPage : null);
    setGuideSlug(next.page === 'guide' ? next.slug : null);
    setAuthorSlug(next.page === 'author' ? next.slug : null);
  };

  const navigateToPath = (pathname: string, title?: string) => {
    applyRoute(pathname);
    window.history.pushState({}, '', pathname);
    window.scrollTo(0, 0);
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

  const navigateToHomeAndScrollToCalendar = () => {
    navigateToHome();
    window.requestAnimationFrame(() => {
      window.requestAnimationFrame(scrollToCalendar);
    });
  };

  const navigateToResources = () => {
    navigateToPath('/resources', 'Resources for tracking major tech events | GlobalTechEvents');
  };

  const navigateToEventsHub = () => {
    navigateToPath('/events', 'Tech Events Directory | GlobalTechEvents');
  };

  const navigateToGuides = () => {
    navigateToPath('/guides', 'Guides | GlobalTechEvents');
  };

  const navigateToHref = (href: string) => {
    if (!href.startsWith('/')) {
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
    navigateToPath(path);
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
    const transitions = events.flatMap(event => [Date.parse(event.startTime), Date.parse(event.endTime) + 1]);
    const nextHour = time + 3_600_000 - time % 3_600_000;
    const next = Math.min(nextHour, ...transitions.filter(value => value > time));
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

  React.useEffect(() => {
    const handlePopState = () => {
      const next = resolveAppRoute(window.location.pathname);
      setCurrentPage(next.page);
      setSeoEventPage(next.page === 'seoEvent' ? next.seoEventPage : null);
      setGuideSlug(next.page === 'guide' ? next.slug : null);
      setAuthorSlug(next.page === 'author' ? next.slug : null);
    };

    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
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
    const href = canonicalHrefForPath(window.location.pathname);
    if (href && href !== HOME_CANONICAL_HREF) setCanonicalUrl(href);
  }, [currentPage]);

  const splitText = (text: string) => {
    const words = text.split(' ');
    return words.map((word, wordIndex) => (
      <span key={`word-${wordIndex}`}>
        <span className="inline-block">
          {word.split('').map((char, charIndex) => (
            <span key={`char-${wordIndex}-${charIndex}`} className="char-hover">
              {char}
            </span>
          ))}
        </span>
        {wordIndex < words.length - 1 ? ' ' : null}
      </span>
    ));
  };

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
    onExploreClick: navigateToHomeAndScrollToCalendar,
    onResourcesClick: navigateToResources,
    onSubmitClick: navigateToEventsHub,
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
          onNewsletterClick={navigateToEventsHub}
          onSubmitClick={navigateToEventsHub}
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
          onNewsletterClick={navigateToEventsHub}
          onSubmitClick={navigateToEventsHub}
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
          onNewsletterClick={navigateToEventsHub}
          onSubmitClick={navigateToEventsHub}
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
      onExploreClick={scrollToCalendar}
      background={
      <div className="shader-bg-container" style={{ pointerEvents: 'none', touchAction: 'none' }}>
        <ShaderGradientCanvas
          style={{
            position: 'fixed',
            inset: 0,
            width: '100%',
            height: '100%',
            pointerEvents: 'none',
            touchAction: 'none',
            userSelect: 'none',
          } as React.CSSProperties}
        >
          <ShaderGradient
            control="query"
            urlString="https://www.shadergradient.co/customize?animate=on&axesHelper=off&bgColor1=%23000000&bgColor2=%23000000&brightness=1.55&cAzimuthAngle=180&cDistance=3.6&cPolarAngle=90&cameraZoom=1&color1=%23ff7a18&color2=%23ffd8a8&color3=%23f2e7ff&destination=onCanvas&embedMode=off&envPreset=city&format=gif&fov=45&frameRate=24&gizmoHelper=hide&grain=on&lightType=3d&pixelDensity=0.9&positionX=-1.4&positionY=0&positionZ=0&range=disabled&rangeEnd=40&rangeStart=0&reflection=0.1&rotationX=0&rotationY=10&rotationZ=50&shader=defaults&type=plane&uAmplitude=1&uDensity=1.3&uFrequency=5.5&uSpeed=0.28&uStrength=4&uTime=0&wireframe=false"
          />
        </ShaderGradientCanvas>
        <div className="absolute inset-0 bg-black/45 pointer-events-none" style={{ touchAction: 'none' }} />
      </div>
      }
    >
      <main className="relative z-10">
        <section className="flex flex-col min-h-[calc(100dvh-7.5rem)] sm:min-h-[calc(100dvh-9rem)] items-center justify-center px-4 sm:px-6 py-8 relative z-10 w-full">
          <div className="text-center max-w-4xl mx-auto w-full sm:px-4">
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.8 }}
              className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-white/5 border border-white/10 text-white/80 text-xs font-medium mb-8"
            >
              <span className="w-1.5 h-1.5 rounded-full bg-primary animate-pulse"></span>
              {isCatalogPreview ? 'Isolated preview · Local 2027 event guides' : '2027 global tech events'}
            </motion.div>

            <h1
              className="hero-title text-[8.75vw] sm:text-5xl md:text-6xl lg:text-7xl font-serif italic mb-6 sm:mb-8 leading-[1.05] text-white relative z-10"
              onMouseMove={(event) => {
                const rect = (event.currentTarget as HTMLElement).getBoundingClientRect();
                const x = ((event.clientX - rect.left) / rect.width - 0.5) * 2;
                const y = ((event.clientY - rect.top) / rect.height - 0.5) * 2;
                event.currentTarget.style.setProperty('--glow-x', `${x * 30}px`);
                event.currentTarget.style.setProperty('--glow-y', `${y * 30}px`);
                event.currentTarget.style.setProperty('--tilt-x', `${y * -2}deg`);
                event.currentTarget.style.setProperty('--tilt-y', `${x * 2}deg`);
                event.currentTarget.style.setProperty('--mx', `${((event.clientX - rect.left) / rect.width) * 100}%`);
                event.currentTarget.style.setProperty('--my', `${((event.clientY - rect.top) / rect.height) * 100}%`);
              }}
              onMouseLeave={(event) => {
                event.currentTarget.style.setProperty('--glow-x', '0px');
                event.currentTarget.style.setProperty('--glow-y', '0px');
                event.currentTarget.style.setProperty('--tilt-x', '0deg');
                event.currentTarget.style.setProperty('--tilt-y', '0deg');
                event.currentTarget.style.setProperty('--mx', '50%');
                event.currentTarget.style.setProperty('--my', '50%');
              }}
            >
              <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 1, delay: 0.2 }}>
                {splitText('The 2027 global')}{' '}
              </motion.div>
              <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 1, delay: 0.4 }}>
                {splitText('tech events calendar —')}{' '}
              </motion.div>
              <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 1, delay: 0.55 }} className="hero-accent block">
                {splitText('subscribe once')}
              </motion.div>
            </h1>

            <motion.p
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ duration: 1, delay: 0.6 }}
              className="text-base sm:text-lg md:text-xl text-white/90 text-balance max-w-2xl mx-auto leading-relaxed mb-8 sm:mb-12 font-sans px-4 [text-shadow:0_2px_16px_rgba(0,0,0,0.5)]"
            >
              Updated for 2027. One free calendar that stays current—from{' '}
              <a href="/events/mwc-barcelona-2027" className="whitespace-nowrap text-white underline decoration-white/40 underline-offset-4 hover:text-primary-light">MWC Barcelona 2027</a>
              {' '}to{' '}
              <a href="/events/stripe-sessions-2027" className="whitespace-nowrap text-white underline decoration-white/40 underline-offset-4 hover:text-primary-light">Stripe Sessions 2027</a>.
            </motion.p>

            <motion.div
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.8, delay: 0.8 }}
              className="flex flex-col items-center"
            >
              <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-start justify-center gap-4 sm:gap-6 w-full px-4">
                <div>
                  <button onClick={() => setShowSubscribeModal(true)} className="btn-primary flex items-center justify-center gap-2 w-full max-w-full whitespace-normal text-center">
                    <Rss size={18} /> Subscribe to the 2027 calendar
                  </button>
                  <p className="mt-2 text-sm text-white/90">Free · Auto-updates</p>
                </div>
                <a href="/events" className="btn-secondary w-full sm:w-auto max-w-full whitespace-normal text-center">
                  Browse all upcoming 2027 events
                </a>
              </div>
              <div className="flex flex-wrap justify-center gap-4 mt-5 text-sm text-white/75">
                <button
                  onClick={() => openWhatsApp('Hero Join WhatsApp', 'home')}
                  className="flex items-center gap-2 hover:text-white group"
                >
                  <MessageCircle size={18} className="group-hover:rotate-12 transition-transform" />
                  Join WhatsApp
                </button>
                <a href="/for-agents" className="hover:text-white underline underline-offset-4">
                  Copy an agent prompt
                </a>
              </div>
              {!isCatalogPreview && <CalendarDownloadProof className="mt-5 max-w-xl text-center text-sm text-white/70 [text-shadow:0_2px_12px_rgba(0,0,0,0.45)]" />}
            </motion.div>
          </div>

          <motion.button
            type="button"
            initial={{ opacity: 0, y: -10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 1, delay: 1.2, repeat: Infinity, repeatType: 'reverse' }}
            className="mt-9 flex flex-col items-center gap-1 text-white/70 hover:text-white transition-colors"
            onClick={scrollToCalendar}
          >
            <span className="text-xs font-medium uppercase tracking-widest mb-1 whitespace-nowrap">View Calendar</span>
            <ChevronDown size={20} className="sm:w-6 sm:h-6 animate-bounce" />
          </motion.button>
        </section>

        <div ref={calendarRef} className="relative z-20 content-section !mt-0 !pt-8 scroll-mt-4 max-w-7xl mx-auto px-4 sm:px-6 pb-32 sm:pb-40">
          {!searchQuery && !tagFilter && locationFilter === 'all' && formatFilter === 'all' && (
            <FeaturedEvents events={filteredEvents} now={now} preview={isCatalogPreview} onEventClick={setSelectedEvent} />
          )}
          {isCatalogPreview ? (
            <p className="text-white/90 text-sm mb-4">
              Isolated preview · These guides show verified local dates. The live calendar is offline.{' '}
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

          {!isCatalogPreview && <FilterPanel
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
              {!isCatalogPreview && <CalendarDownloadProof className="text-sm text-white/70 sm:text-right" />}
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

          {!isCatalogPreview && <div className="min-h-[300px] sm:min-h-[500px] relative">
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
        onCalendarClick={scrollToCalendar}
        onEventsClick={navigateToEventsHub}
        onGuidesClick={navigateToGuides}
        onNewsletterClick={navigateToEventsHub}
        onSubmitClick={navigateToEventsHub}
        onWhatsAppClick={() => openWhatsApp('Footer WhatsApp', 'home')}
        onPrivacyClick={navigateToPrivacy}
        onTermsClick={navigateToTerms}
      />

      <EventDetail event={selectedEvent} onClose={() => setSelectedEvent(null)} onToast={success} />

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
