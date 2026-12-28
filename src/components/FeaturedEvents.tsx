import React from 'react';
import { TechEvent } from '../types';
import { format } from 'date-fns';
import { MapPin, Globe, Calendar, Sparkles } from 'lucide-react';
import { ALL_SEO_EVENT_PAGES } from '../data/seoEventPages';
import { featuredGuides, selectActiveEvents } from '../utils/eventSchedule';

interface FeaturedEventsProps {
  events: TechEvent[];
  now: number;
  preview: boolean;
  onEventClick: (event: TechEvent) => void;
}

const FeaturedEvents: React.FC<FeaturedEventsProps> = ({ events, now, preview, onEventClick }) => {
  const guides = preview ? featuredGuides(ALL_SEO_EVENT_PAGES, now) : [];
  const featuredEvents = preview ? [] : selectActiveEvents(events, now, true).slice(0, 4);

  if (!guides.length && !featuredEvents.length) {
    return null;
  }

  return (
    <div className="mb-12">
      {/* Header - 图标强化，置於月历之前 */}
      <div className="flex items-center gap-4 mb-6">
        <div className="flex items-center justify-center w-12 h-12 rounded-2xl bg-primary/15 border border-primary/30 text-primary">
          <Sparkles size={28} strokeWidth={2} aria-hidden />
        </div>
        <div>
          <span className="text-xs font-bold uppercase tracking-widest text-white/90 mb-1 block">Featured</span>
          <h2 className="text-2xl sm:text-3xl font-serif italic text-white">
            {preview ? '2027 conferences' : 'Live & upcoming'}
          </h2>
        </div>
      </div>

      {/* Events Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-6">
        {guides.map(guide => (
          <a key={guide.slug} href={`/events/${guide.slug}`} className="group glass-panel p-5 hover:border-primary/40">
            <span className="inline-block rounded-full bg-emerald-400/10 text-emerald-300 text-xs px-3 py-1">{guide.status}</span>
            <h3 className="text-xl font-serif italic text-white group-hover:text-primary-light my-3">{guide.name}</h3>
            <p className="text-sm text-primary-light">{guide.dates} · {guide.label}</p>
            <p className="text-sm text-white/85 mt-2">{guide.place}</p>
            <p className="text-xs text-white/65 mt-1">{guide.venue}</p>
          </a>
        ))}
        {featuredEvents.map((event) => (
            <button
              type="button"
              key={event.id}
              onClick={() => onEventClick(event)}
              className="text-left group glass-panel p-5 sm:p-6 cursor-pointer hover:border-primary/30 transition-all active:scale-[0.99]"
            >
              <span className="inline-block rounded-full bg-emerald-400/10 text-emerald-300 text-xs px-3 py-1 mb-3">
                {event.status === 'live' ? 'Live' : 'Upcoming'}
              </span>

              {/* Event Title */}
              <h3 className="text-lg sm:text-xl font-serif italic text-white mb-3 leading-tight group-hover:text-primary transition-colors line-clamp-2">
                {event.title}
              </h3>

              {/* Event Meta */}
              <div className="space-y-2 mb-4">
                <div className="flex items-center gap-2 text-white/80 text-sm">
                  <Calendar size={14} className="flex-shrink-0" />
                  <span className="text-xs">{format(new Date(event.startTime), 'MMM dd, yyyy · HH:mm O')}</span>
                </div>
                <div className="flex items-center gap-2 text-white/80 text-sm">
                  {event.format === 'online' ? (
                    <>
                      <Globe size={14} className="text-emerald-400 flex-shrink-0" />
                      <span className="text-xs text-emerald-400">Online Event</span>
                    </>
                  ) : (
                    <>
                      <MapPin size={14} className="text-primary flex-shrink-0" />
                      <span className="text-xs truncate">{event.location?.city || 'Location TBD'}</span>
                    </>
                  )}
                </div>
              </div>

              {/* Event Summary */}
              {event.summary && (
                <p className="text-white/70 text-xs leading-relaxed line-clamp-2 mb-4">
                  {event.summary}
                </p>
              )}

              {/* Tags */}
              {event.tags && event.tags.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {event.tags.slice(0, 3).map((tag, index) => (
                    <span
                      key={index}
                      className="text-[10px] px-2 py-0.5 bg-white/5 border border-white/10 rounded-full text-white/70"
                    >
                      {tag}
                    </span>
                  ))}
                </div>
              )}
            </button>
        ))}
      </div>
    </div>
  );
};

export default FeaturedEvents;
