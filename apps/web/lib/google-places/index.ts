import type { GoogleReview } from '@louez/types'
import { env } from '@/env'
import { type PlaceFailure, toPlaceFailure } from './util.place-failures'

const QUOTA_OR_BILLING_STATUSES = new Set(['OVER_QUERY_LIMIT', 'OVER_DAILY_LIMIT', 'REQUEST_DENIED'])
/** How long a search or a details call may take before Google counts as unreachable. */
const PLACES_TIMEOUT_MS = 8000

/** The instance's key, read at each call; null when it has none (a self-hosted Louez may not). */
const getApiKey = (): string | null => env.GOOGLE_PLACES_API_KEY?.trim() || null

/** Whether this instance has a Google Places API key, so searching for a listing can work. */
export function isGooglePlacesConfigured(): boolean {
  return getApiKey() !== null
}

export interface PlaceSearchResult {
  placeId: string
  name: string
  address: string
  rating?: number
  reviewCount?: number
  photoUrl?: string
}

/**
 * Why a search gave no listings, when Google did not answer it.
 * - `not_configured`: this instance has no API key.
 * - `denied`: Google refused the key (invalid, or the Places API or billing off).
 * - `quota_exceeded`: the key's quota is spent.
 * - `temporary`: Google answered an error, too late, or not at all.
 */
export type PlaceSearchFailure = 'not_configured' | 'denied' | 'quota_exceeded' | 'temporary'

/** A search's listings, none included, or why Google gave none. */
export type PlaceSearchLookup =
  | { ok: true; results: PlaceSearchResult[] }
  | { ok: false; failure: PlaceSearchFailure }

const SEARCH_FAILURES = new Map<string, PlaceSearchFailure>([
  ['REQUEST_DENIED', 'denied'],
  ['OVER_QUERY_LIMIT', 'quota_exceeded'],
  ['OVER_DAILY_LIMIT', 'quota_exceeded'],
])

/**
 * Why Google refused a search. `OVER_QUERY_LIMIT` also answers a project whose
 * billing is off or invalid: that one is a refusal, which waiting never lifts.
 */
const toSearchFailure = (status: unknown, message: unknown): PlaceSearchFailure => {
  if (status === 'OVER_QUERY_LIMIT' && typeof message === 'string' && /billing/i.test(message)) {
    return 'denied'
  }
  return (typeof status === 'string' && SEARCH_FAILURES.get(status)) || 'temporary'
}

const PHOTO_MAX_WIDTH = 100
const PHOTO_TIMEOUT_MS = 3000
/** Where Google serves the photos: the only host the page may show one from (img-src). */
const PHOTO_HOST = 'lh3.googleusercontent.com'

/**
 * The address of a place's photo that a browser may load. Google's photo
 * endpoint takes our API key and answers a redirect to the image: the server
 * follows it, so the key never leaves here. Without one, the page shows its icon.
 */
async function resolvePhotoUrl(photoReference: string, apiKey: string): Promise<string | undefined> {
  const url = new URL('https://maps.googleapis.com/maps/api/place/photo')
  url.searchParams.set('maxwidth', String(PHOTO_MAX_WIDTH))
  url.searchParams.set('photo_reference', photoReference)
  url.searchParams.set('key', apiKey)
  try {
    const response = await fetch(url, {
      redirect: 'manual',
      signal: AbortSignal.timeout(PHOTO_TIMEOUT_MS),
    })
    const location = response.headers.get('location')
    if (!location || !URL.canParse(location)) return undefined
    const photo = new URL(location)
    return photo.protocol === 'https:' && photo.host === PHOTO_HOST ? photo.href : undefined
  } catch {
    return undefined
  }
}

export interface PlaceDetails {
  placeId: string
  name: string
  address: string
  rating: number | null
  reviewCount: number | null
  reviews: GoogleReview[]
  mapsUrl: string
}

export type PlaceLookup = { details: PlaceDetails } | { details: null; failure: PlaceFailure }

function logPlacesApiError(
  context: 'search' | 'details',
  status?: string,
  message?: string,
  placeId?: string,
): void {
  if (status && QUOTA_OR_BILLING_STATUSES.has(status)) {
    console.warn(
      `Google Places ${context} unavailable due to quota/billing limits (${status}). Returning fallback data.`
    )
    return
  }

  console.error('Google Places API error:', status, message, ...(placeId ? [placeId] : []))
}

/**
 * Search for places using Google Places API Text Search: the listings, none
 * when Google has none, or why Google gave no answer.
 */
export async function searchPlaces(query: string): Promise<PlaceSearchLookup> {
  const apiKey = getApiKey()
  if (!apiKey) {
    console.error('GOOGLE_PLACES_API_KEY is not configured')
    return { ok: false, failure: 'not_configured' }
  }

  if (!query || query.length < 2) {
    return { ok: true, results: [] }
  }

  try {
    const url = new URL('https://maps.googleapis.com/maps/api/place/textsearch/json')
    url.searchParams.set('query', query)
    url.searchParams.set('type', 'establishment')
    url.searchParams.set('key', apiKey)

    const response = await fetch(url.toString(), { signal: AbortSignal.timeout(PLACES_TIMEOUT_MS) })
    if (!response.ok) {
      logPlacesApiError('search', `HTTP ${response.status}`)
      return { ok: false, failure: 'temporary' }
    }
    const data = await response.json()

    if (data.status !== 'OK' && data.status !== 'ZERO_RESULTS') {
      logPlacesApiError('search', data.status, data.error_message)
      return { ok: false, failure: toSearchFailure(data.status, data.error_message) }
    }

    // An `OK` answer always lists its results: one without is no answer.
    if (data.status === 'OK' && !Array.isArray(data.results)) {
      logPlacesApiError('search', data.status, 'OK answer without a results list')
      return { ok: false, failure: 'temporary' }
    }

    const results = await Promise.all((data.results || []).slice(0, 5).map(async (result: {
      place_id: string
      name: string
      formatted_address: string
      rating?: number
      user_ratings_total?: number
      photos?: { photo_reference: string }[]
    }) => ({
      placeId: result.place_id,
      name: result.name,
      address: result.formatted_address,
      rating: result.rating,
      reviewCount: result.user_ratings_total,
      photoUrl: result.photos?.[0]?.photo_reference
        ? await resolvePhotoUrl(result.photos[0].photo_reference, apiKey)
        : undefined,
    })))
    return { ok: true, results }
  } catch (error) {
    // A timeout, a network failure or an answer that is not JSON.
    console.error('Error searching Google Places:', error)
    return { ok: false, failure: 'temporary' }
  }
}

/**
 * Get place details including reviews
 */
export async function getPlaceDetails(placeId: string): Promise<PlaceDetails | null> {
  return (await lookupPlaceDetails(placeId)).details
}

/**
 * Get place details including reviews, or why Google gave none
 */
export async function lookupPlaceDetails(placeId: string): Promise<PlaceLookup> {
  const apiKey = getApiKey()
  if (!apiKey) {
    console.error('GOOGLE_PLACES_API_KEY is not configured')
    return { details: null, failure: 'temporary' }
  }

  try {
    const url = new URL('https://maps.googleapis.com/maps/api/place/details/json')
    url.searchParams.set('place_id', placeId)
    url.searchParams.set('fields', 'place_id,name,formatted_address,rating,user_ratings_total,reviews,url')
    url.searchParams.set('reviews_sort', 'newest')
    url.searchParams.set('reviews_no_translations', 'true')
    url.searchParams.set('key', apiKey)

    const response = await fetch(url.toString(), { signal: AbortSignal.timeout(PLACES_TIMEOUT_MS) })
    if (!response.ok) {
      logPlacesApiError('details', `HTTP ${response.status}`, undefined, placeId)
      return { details: null, failure: 'temporary' }
    }
    const data = await response.json()

    if (data.status !== 'OK') {
      logPlacesApiError('details', data.status, data.error_message, placeId)
      return { details: null, failure: toPlaceFailure(data.status) }
    }

    const result = data.result

    const reviews: GoogleReview[] = (result.reviews || []).slice(0, 5).map((review: {
      author_name: string
      profile_photo_url?: string
      rating: number
      text: string
      relative_time_description: string
      time: number
    }) => ({
      authorName: review.author_name,
      authorPhotoUrl: review.profile_photo_url,
      rating: review.rating,
      text: review.text,
      relativeTimeDescription: review.relative_time_description,
      time: review.time,
    }))

    return {
      details: {
        placeId: result.place_id,
        name: result.name,
        address: result.formatted_address,
        rating: result.rating || null,
        reviewCount: result.user_ratings_total || null,
        reviews,
        mapsUrl: result.url || buildMapsUrl(placeId),
      },
    }
  } catch (error) {
    console.error('Error fetching Google Place details:', error)
    return { details: null, failure: 'temporary' }
  }
}

/**
 * Build Google Maps profile URL for a place
 */
export function buildMapsUrl(placeId: string): string {
  return `https://www.google.com/maps/place/?q=place_id:${placeId}`
}

/**
 * Build Google Maps review URL for leaving a review
 */
export function buildReviewUrl(placeId: string): string {
  return `https://search.google.com/local/writereview?placeid=${placeId}`
}
