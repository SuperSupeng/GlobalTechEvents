import type { TechEvent } from '../types';
import { isWholeDayPlaceholder, selectActiveEvents } from '../utils/eventSchedule';
import { isIsolatedPreview } from '../config/preview';

const databaseEnabled = !isIsolatedPreview && import.meta.env?.VITE_SUPABASE_URL && import.meta.env?.VITE_SUPABASE_ANON_KEY;

export interface EventFilters {
  search?: string;
  format?: 'all' | 'online' | 'offline' | 'hybrid';
  location?: string;
  tag?: string;
  startDate?: Date;
  endDate?: Date;
  limit?: number;
  offset?: number;
}

/**
 * 获取活动列表
 */
export async function fetchEvents(filters: EventFilters = {}): Promise<TechEvent[]> {
  if (!databaseEnabled) return [];
  try {
    const { supabase } = await import('../config/supabase');
    return await readEventPage(supabase, filters, Date.now());
  } catch (error) {
    console.error('Failed to fetch events:', error);
    throw error;
  }
}

export async function readEventPage(
  client: Pick<typeof import('../config/supabase').supabase, 'from'>,
  filters: EventFilters,
  now: number,
): Promise<TechEvent[]> {
  const offset = filters.offset ?? 0;
  const limit = filters.limit ?? 100;
  const batch = 100;
  const eligible: TechEvent[] = [];
  // Offset and limit count eligible rows, not rejected DB candidates.
  for (let from = 0; eligible.length < offset + limit; from += batch) {
    let query = client
      .from('events')
      .select('*')
      // A venue can still be on the last printed day after its UTC sentinel.
      // This is a coarse filter only. Apply the exact rule before counting rows.
      .in('status', ['upcoming', 'live'])
      .gte('end_time', new Date(now - 14 * 3_600_000).toISOString())
      .order('start_time', { ascending: true })
      .order('id', { ascending: true });

    // 格式筛选
    if (filters.format && filters.format !== 'all') {
      query = query.eq('format', filters.format);
    }

    // 地点筛选
    if (filters.location && filters.location !== 'all') {
      if (filters.location === 'online') {
        query = query.eq('format', 'online');
      } else {
        // 搜索城市或国家（清理输入防止注入）
        const cityName = filters.location.split(',')[0].trim()
          .replace(/[^\w\s\u4e00-\u9fa5-]/g, ''); // 只保留字母、数字、空格、中文、连字符
        
        if (cityName) {
          query = query.or(`location->>city.eq.${cityName},location->>country.eq.${cityName}`);
        }
      }
    }

    // Tag filter (e.g. Featured for paid/partner events)
    if (filters.tag) {
      query = query.contains('tags', [filters.tag]);
    }

    // Search keywords
    if (filters.search) {
      const searchTerm = `%${filters.search}%`;
      query = query.or(`title.ilike.${searchTerm},summary.ilike.${searchTerm}`);
    }

    // 日期范围
    if (filters.startDate) {
      query = query.gte('start_time', filters.startDate.toISOString());
    }

    if (filters.endDate) {
      query = query.lte('start_time', filters.endDate.toISOString());
    }

    const { data, error } = await query.range(from, from + batch - 1);
    if (error) throw error;
    if (!data?.length) break;
    eligible.push(...selectActiveEvents(data.map(transformEvent), now, filters.tag === 'Featured'));
    if (data.length < batch) break;
  }
  return eligible.slice(offset, offset + limit);
}

/**
 * 获取单个活动详情
 */
export async function fetchEventById(id: string): Promise<TechEvent | null> {
  if (!databaseEnabled) return null;
  try {
    const { supabase } = await import('../config/supabase');
    const { data, error } = await supabase
      .from('events')
      .select('*')
      .eq('id', id)
      .single();

    if (error) {
      console.error('Error fetching event:', error);
      throw error;
    }

    return data ? transformEvent(data) : null;
  } catch (error) {
    console.error('Failed to fetch event:', error);
    return null;
  }
}

/**
 * 获取所有唯一的地点列表
 */
export async function fetchLocations(): Promise<string[]> {
  if (!databaseEnabled) return [];
  try {
    const { supabase } = await import('../config/supabase');
    const { data, error } = await supabase
      .from('events')
      .select('location')
      .not('location', 'is', null);

    if (error) {
      console.error('Error fetching locations:', error);
      throw error;
    }

    // 提取唯一城市列表
    const locations = new Set<string>();
    (data || []).forEach((event: any) => {
      if (event.location?.city && event.location?.country) {
        locations.add(`${event.location.city}, ${event.location.country}`);
      }
    });

    return Array.from(locations).sort();
  } catch (error) {
    console.error('Failed to fetch locations:', error);
    return [];
  }
}

/**
 * 转换数据库格式到前端类型
 */
function transformEvent(dbEvent: any): TechEvent {
  const placeholder = isWholeDayPlaceholder(dbEvent.start_time, dbEvent.end_time, dbEvent.timezone);
  return {
    id: dbEvent.id,
    title: dbEvent.title,
    summary: dbEvent.summary || '',
    coverImage: dbEvent.cover_image,
    startTime: dbEvent.start_time,
    endTime: dbEvent.end_time,
    timezone: dbEvent.timezone,
    isAllDay: placeholder || dbEvent.is_all_day,
    isWholeDayPlaceholder: placeholder,
    format: dbEvent.format,
    location: dbEvent.location,
    tags: dbEvent.tags || [],
    language: dbEvent.language || ['English'],
    links: dbEvent.links,
    organizer: dbEvent.organizer,
    price: dbEvent.price || { type: 'unknown' },
    status: dbEvent.status,
  };
}
