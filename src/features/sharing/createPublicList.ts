import { ensureAnonymousUser, supabase } from '../../lib/supabase'
import { saveTierList, type TierListSnapshot } from '../persistence/saveTierList'

export async function createPublicList(listId: string, snapshot: TierListSnapshot) {
  const user = await ensureAnonymousUser()
  const { error } = await supabase.from('tier_lists').upsert(
    { id: listId, user_id: user.id, title: 'TierStudio template', public_slug: listId, is_public: true },
    { onConflict: 'id' },
  )
  if (error) throw error
  await saveTierList(listId, snapshot)
  return `${window.location.origin}/lists/${encodeURIComponent(listId)}`
}
