'use client'

import { useEffect } from 'react'
import { useSession } from 'next-auth/react'
import { forgetAccountFavorites, startFavoritesSync } from '@/lib/favorites-sync'

export default function FavoritesSync() {
  const { data: session, status } = useSession()
  const userId = session?.user?.id

  useEffect(() => {
    if (status === 'unauthenticated') forgetAccountFavorites()
    if (status === 'authenticated' && userId) return startFavoritesSync(userId)
  }, [status, userId])

  return null
}
