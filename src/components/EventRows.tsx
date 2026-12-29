import type { DatedGuide } from '../utils/eventSchedule';
import { formatGuideDates, statusLabel } from '../utils/eventSchedule';

// The static directory and the in-app directory render the same list and CSS.
export function EventRows({ items, compact = false }: { items: DatedGuide[]; compact?: boolean }) {
  return (
    <ul className={compact ? 'event-rows nearest' : 'event-rows'}>
      {items.map(item => {
        const dated = ['live', 'upcoming', 'ended'].includes(item.phase);
        const format = item.format === 'offline' ? 'In person' : item.format === 'hybrid' ? 'Hybrid' : 'Online';
        const city = item.city?.trim();
        const place = item.format === 'online' ? 'Online'
          : !city || /^(TBA|TBD|In person|Hybrid|Online)$/i.test(city) ? 'Location TBD'
          : compact ? city : `${city} · ${format}`;
        return (
          <li key={item.slug}>
            <a className="event-row" data-status={item.phase} href={`/events/${item.slug}`}>
              <span className="event-date">{dated ? formatGuideDates(item.startDate, item.endDate) : 'Dates pending'}</span>
              <span className="event-name">{item.eventName}</span>
              <span className="event-place">{place}</span>
              <span className="event-badge">{statusLabel[item.phase]}</span>
              <span className="event-cue" aria-hidden="true">→</span>
            </a>
          </li>
        );
      })}
    </ul>
  );
}

export function HomeLead({ items }: { items: { slug: string; name: string }[] }) {
  const mwc = items.find(item => item.slug === 'mwc-barcelona-2027');
  const stripe = items.find(item => item.slug === 'stripe-sessions-2027');
  return (
    <p className="home-lead">
      Updated for 2027. One free calendar that stays current{mwc && stripe && (
        <>—from <a href={`/events/${mwc.slug}`}>{mwc.name}</a> to <a href={`/events/${stripe.slug}`}>{stripe.name}</a></>
      )}.
    </p>
  );
}
