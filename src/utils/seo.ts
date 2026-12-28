import { HOME_CANONICAL_HREF, SITE_ORIGIN } from '../seo/shellCanonicals.ts';
import type { TechEvent } from '../types';

interface SEOMetadata {
  title: string;
  description: string;
  keywords: string;
  ogType?: 'article' | 'website';
  ogTitle: string;
  ogDescription: string;
  ogImage?: string;
  twitterCard: 'summary' | 'summary_large_image';
  canonicalUrl: string;
}

/**
 * 生成首页 SEO metadata
 */
export function getHomeSEO(): SEOMetadata {
  const title = '2027 Global Tech Events Calendar — Subscribe Once';
  const description = 'Track verified 2027 global tech, AI, and developer conferences in one free calendar. Subscribe once to follow upcoming events from CES and NRF to MWC Barcelona, NVIDIA GTC, and Stripe Sessions.';
  return {
    title,
    description,
    keywords: 'tech events calendar, global conferences, industry events, ICS subscribe',
    ogTitle: title,
    ogDescription: description,
    twitterCard: 'summary_large_image',
    canonicalUrl: HOME_CANONICAL_HREF,
  };
}

/**
 * 生成活动详情页 SEO metadata
 */
export function getEventSEO(event: TechEvent): SEOMetadata {
  const eventDate = new Date(event.startTime).toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'long',
    day: 'numeric'
  });
  
  const location = event.format === 'online' 
    ? 'Online Event' 
    : `${event.location?.city}, ${event.location?.country}`;

  return {
    title: `${event.title} - ${eventDate} | GlobalTechEvents`,
    description: `${event.summary.substring(0, 155)}... Join this ${event.format} tech event. ${event.price.type === 'free' ? 'Free admission' : event.price.range}.`,
    keywords: `${event.tags.join(', ')}, ${event.title}, tech event, ${location}, ${eventDate}`,
    ogTitle: event.title,
    ogDescription: event.summary,
    ogImage: event.coverImage,
    twitterCard: event.coverImage ? 'summary_large_image' : 'summary',
    canonicalUrl: `https://www.globaltechevents.xyz/event/${event.id}`,
  };
}

/**
 * 生成标签页 SEO metadata
 */
export function getTagSEO(tag: string): SEOMetadata {
  return {
    title: `${tag} Events & Conferences 2026 | GlobalTechEvents`,
    description: `Discover upcoming ${tag} events, conferences, and meetups worldwide. Find the best ${tag} tech events, workshops, and networking opportunities.`,
    keywords: `${tag} events, ${tag} conferences, ${tag} meetups, ${tag} summit, ${tag} hackathon, ${tag} workshop`,
    ogTitle: `Best ${tag} Events & Conferences`,
    ogDescription: `Explore ${tag} events happening around the world. Stay updated with the latest ${tag} conferences and meetups.`,
    twitterCard: 'summary',
    canonicalUrl: `https://www.globaltechevents.xyz/tag/${tag.toLowerCase()}`,
  };
}

/**
 * 生成地区页 SEO metadata
 */
export function getLocationSEO(location: string): SEOMetadata {
  return {
    title: `Tech Events in ${location} 2026 | GlobalTechEvents`,
    description: `Find tech conferences, developer meetups, and AI summits in ${location}. Discover upcoming technology events happening in ${location}.`,
    keywords: `tech events ${location}, developer conferences ${location}, tech meetup ${location}, AI summit ${location}, hackathon ${location}`,
    ogTitle: `Tech Events in ${location}`,
    ogDescription: `Explore upcoming tech events, conferences, and meetups in ${location}. Connect with the tech community.`,
    twitterCard: 'summary',
    canonicalUrl: `https://www.globaltechevents.xyz/location/${location.toLowerCase().replace(/\s+/g, '-')}`,
  };
}

/**
 * 更新页面 meta 标签
 */
export function updateMetaTags(metadata: SEOMetadata) {
  // Title
  document.title = metadata.title;

  // Meta Description
  updateOrCreateMetaTag('name', 'description', metadata.description);
  updateOrCreateMetaTag('name', 'keywords', metadata.keywords);

  // Open Graph
  updateOrCreateMetaTag('property', 'og:title', metadata.ogTitle);
  updateOrCreateMetaTag('property', 'og:description', metadata.ogDescription);
  updateOrCreateMetaTag('property', 'og:url', metadata.canonicalUrl);
  updateOrCreateMetaTag('property', 'og:type', metadata.ogType ?? 'website');
  
  if (metadata.ogImage) {
    updateOrCreateMetaTag('property', 'og:image', metadata.ogImage);
  } else {
    document.querySelectorAll('meta[property="og:image"], meta[name="twitter:image"]').forEach(tag => tag.remove());
  }

  // Twitter Card
  updateOrCreateMetaTag('name', 'twitter:card', metadata.twitterCard);
  updateOrCreateMetaTag('name', 'twitter:title', metadata.ogTitle);
  updateOrCreateMetaTag('name', 'twitter:description', metadata.ogDescription);
  
  if (metadata.ogImage) {
    updateOrCreateMetaTag('name', 'twitter:image', metadata.ogImage);
  }

  // Canonical URL
  updateOrCreateLinkTag('canonical', metadata.canonicalUrl);
}

/**
 * 辅助函数：更新或创建 meta 标签
 */
function updateOrCreateMetaTag(attribute: string, name: string, content: string) {
  let element = document.querySelector(`meta[${attribute}="${name}"]`) as HTMLMetaElement;
  
  if (!element) {
    element = document.createElement('meta');
    element.setAttribute(attribute, name);
    document.head.appendChild(element);
  }
  
  element.content = content;
}

function updateOrCreateLinkTag(rel: string, href: string) {
  let element = document.querySelector(`link[rel="${rel}"]`) as HTMLLinkElement;
  
  if (!element) {
    element = document.createElement('link');
    element.rel = rel;
    document.head.appendChild(element);
  }
  
  element.href = href;
}

export function setCanonicalUrl(href: string) {
  updateOrCreateLinkTag('canonical', href);
}

/**
 * 生成 JSON-LD 结构化数据（活动）
 */
export function generateEventSchema(event: TechEvent): string {
  const schema = {
    '@context': 'https://schema.org',
    '@type': 'Event',
    name: event.title,
    description: event.summary,
    startDate: event.startTime,
    endDate: event.endTime,
    eventStatus: 'https://schema.org/EventScheduled',
    eventAttendanceMode: event.format === 'online' 
      ? 'https://schema.org/OnlineEventAttendanceMode'
      : event.format === 'hybrid'
      ? 'https://schema.org/MixedEventAttendanceMode'
      : 'https://schema.org/OfflineEventAttendanceMode',
    location: event.format === 'online' ? {
      '@type': 'VirtualLocation',
      url: event.links.officialSite
    } : {
      '@type': 'Place',
      name: event.location?.city,
      address: {
        '@type': 'PostalAddress',
        addressLocality: event.location?.city,
        addressCountry: event.location?.country,
      }
    },
    image: event.coverImage ? [event.coverImage] : [],
    organizer: {
      '@type': 'Organization',
      name: event.organizer.name,
      url: event.links.officialSite
    },
    offers: event.price.type === 'free' ? {
      '@type': 'Offer',
      price: '0',
      priceCurrency: 'USD',
      availability: 'https://schema.org/InStock',
      url: event.links.registration || event.links.officialSite
    } : undefined,
    url: event.links.officialSite,
    isAccessibleForFree: event.price.type === 'free',
  };

  return JSON.stringify(schema);
}

/**
 * 注入结构化数据到页面
 */
export function injectSchema(schemaJson: string) {
  // 移除旧的 schema
  const oldSchema = document.querySelector('script[type="application/ld+json"]');
  if (oldSchema) {
    oldSchema.remove();
  }

  // 注入新的 schema
  const script = document.createElement('script');
  script.type = 'application/ld+json';
  script.text = schemaJson;
  document.head.appendChild(script);
  return () => {
    script.remove();
    if (oldSchema) document.head.appendChild(oldSchema);
  };
}

export function eventsDirectorySchema(events: { slug: string; eventName: string }[]) {
  return {
    '@context': 'https://schema.org',
    '@type': 'CollectionPage',
    name: 'Tech events directory',
    url: `${SITE_ORIGIN}/events`,
    description:
      'Directory of major tech event guides on GlobalTechEvents. Each guide links dates and location; confirm registration on the official site.',
    isPartOf: {
      '@type': 'WebSite',
      name: 'GlobalTechEvents',
      url: `${SITE_ORIGIN}/`,
    },
    mainEntity: {
      '@type': 'ItemList',
      numberOfItems: events.length,
      itemListElement: events.map((event, index) => ({
        '@type': 'ListItem',
        position: index + 1,
        name: event.eventName,
        url: `${SITE_ORIGIN}/events/${event.slug}`,
      })),
    },
  };
}
