'use client'

import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useCallback,
  useState,
  ReactNode,
} from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { useRouter } from 'next/navigation'
import { toastManager } from '@louez/ui'
import type { ReservationPoll } from '@louez/api/contracts/reservations'
import { useTranslations } from 'next-intl'
import { reservationsQueries } from '@/lib/queries/reservations.queries'
import {
  invalidateReservationList,
  invalidateReservationTimelines,
} from '@/lib/orpc/invalidation'

interface ReservationPollingContextValue {
  pendingCount: number
  pendingSupplierInvoices: number
  pendingReservations: ReservationPoll['pendingReservations']
  isPolling: boolean
  /** When the counters were last read: null until the first poll answered. */
  lastUpdated: Date | null
  /** Reads the counters from the server now. */
  refresh: () => Promise<void>
}

export const ReservationPollingContext = createContext<ReservationPollingContextValue | null>(null)

interface ReservationPollingProviderProps {
  children: ReactNode
  /** Polling interval in milliseconds (default: 30000 = 30 seconds) */
  interval?: number
  /** Whether to play sound on new reservation (default: true) */
  playSound?: boolean
  /** Sound file path (default: /sounds/notification.mp3) */
  soundPath?: string
}

export function ReservationPollingProvider({
  children,
  interval = 30000,
  playSound = true,
  soundPath = '/sounds/notification.mp3',
}: ReservationPollingProviderProps) {
  const router = useRouter()
  const queryClient = useQueryClient()
  const t = useTranslations('dashboard.notifications')

  const [pendingCount, setPendingCount] = useState(0)
  const [pendingSupplierInvoices, setPendingSupplierInvoices] = useState(0)
  const [pendingReservations, setPendingReservations] = useState<
    ReservationPoll['pendingReservations']
  >([])
  const [isPolling, setIsPolling] = useState(false)
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null)

  const lastReservationIdRef = useRef<string | null>(null)
  const lastReservationCreatedAtRef = useRef<number | null>(null)
  const audioRef = useRef<HTMLAudioElement | null>(null)
  const isFirstPollRef = useRef(true)

  // Initialize audio element
  useEffect(() => {
    if (playSound && typeof window !== 'undefined') {
      audioRef.current = new Audio(soundPath)
      audioRef.current.volume = 0.5
    }
    return () => {
      audioRef.current = null
    }
  }, [playSound, soundPath])

  const playNotificationSound = useCallback(() => {
    if (audioRef.current && playSound) {
      audioRef.current.currentTime = 0
      audioRef.current.play().catch((error) => {
        console.debug('Could not play notification sound:', error)
      })
    }
  }, [playSound])

  const poll = useCallback(async (fresh = false) => {
    try {
      setIsPolling(true)
      // A refresh asks the server again, even within the cache's few seconds.
      const data: ReservationPoll = await queryClient.fetchQuery(
        fresh ? { ...reservationsQueries.poll(), staleTime: 0 } : reservationsQueries.poll(),
      )

      // Always update pending count
      setPendingCount(data.pendingCount)
      setPendingSupplierInvoices(data.pendingSupplierInvoices)
      setPendingReservations(data.pendingReservations)
      setLastUpdated(new Date())

      // On first poll, just store the reference values
      if (isFirstPollRef.current) {
        lastReservationIdRef.current = data.latestReservation?.id || null
        lastReservationCreatedAtRef.current = data.latestReservation
          ? Date.parse(data.latestReservation.createdAt)
          : null
        isFirstPollRef.current = false
        return
      }

      const latestReservationCreatedAt = data.latestReservation
        ? Date.parse(data.latestReservation.createdAt)
        : null

      // Check if there's a newly submitted storefront reservation request
      const hasNewReservation =
        data.latestReservation &&
        lastReservationIdRef.current !== data.latestReservation.id &&
        latestReservationCreatedAt !== null &&
        latestReservationCreatedAt > (lastReservationCreatedAtRef.current || 0)

      if (hasNewReservation) {
        // Update references
        lastReservationIdRef.current = data.latestReservation!.id
        lastReservationCreatedAtRef.current = latestReservationCreatedAt

        // Play sound
        playNotificationSound()

        // Show toast notification
        toastManager.add({
          title: t('newReservation', { number: data.latestReservation!.number }),
          description: t('newReservationDescription'),
          type: 'info',
        })

        // Refresh the page data
        router.refresh()
        await Promise.all([
          invalidateReservationList(queryClient),
          invalidateReservationTimelines(queryClient),
        ])
      } else if (
        data.latestReservation &&
        latestReservationCreatedAt !== null &&
        latestReservationCreatedAt > (lastReservationCreatedAtRef.current || 0)
      ) {
        lastReservationIdRef.current = data.latestReservation.id
        lastReservationCreatedAtRef.current = latestReservationCreatedAt
      }
    } catch (error) {
      console.debug('Polling error:', error)
    } finally {
      setIsPolling(false)
    }
  }, [queryClient, router, playNotificationSound, t])

  const refresh = useCallback(async () => {
    await poll(true)
  }, [poll])

  useEffect(() => {
    // Initial poll
    poll()

    // Set up interval
    const intervalId = setInterval(() => poll(), interval)

    return () => {
      clearInterval(intervalId)
    }
  }, [poll, interval])

  return (
    <ReservationPollingContext.Provider
      value={{
        pendingCount,
        pendingSupplierInvoices,
        pendingReservations,
        isPolling,
        lastUpdated,
        refresh,
      }}
    >
      {children}
    </ReservationPollingContext.Provider>
  )
}

export function useReservationPolling() {
  const context = useContext(ReservationPollingContext)
  if (!context) {
    throw new Error('useReservationPolling must be used within a ReservationPollingProvider')
  }
  return context
}
