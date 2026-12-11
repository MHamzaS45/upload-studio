import { ensureAnonymousUser, supabase } from '../../lib/supabase'
import type { TierItem } from '../tier-list/types'

export type TierListSnapshot = {
  tiersById: Record<string, { id: string; name: string; color: string }>
  tierOrder: string[]
  itemsById: Record<string, TierItem>
  itemIdsByTier: Record<string, string[]>
  unrankedItemIds: string[]
}

type ItemPosition = { tier_id: string | null; sort_order: number }

// Object URLs only resolve inside the browser session that created them, so they are never written to the database.
function persistableImageUrl(imageUrl: string) {
  return imageUrl.startsWith('blob:') ? null : imageUrl
}

function buildItemPositions(snapshot: TierListSnapshot) {
  const positions = new Map<string, ItemPosition>()
  snapshot.tierOrder.forEach((tierId) => {
    const itemIds = snapshot.itemIdsByTier[tierId] ?? []
    itemIds.forEach((itemId, index) => positions.set(itemId, { tier_id: tierId, sort_order: index }))
  })
  snapshot.unrankedItemIds.forEach((itemId, index) => positions.set(itemId, { tier_id: null, sort_order: index }))
  return positions
}

// Removes rows the board no longer contains so reset or deleted rows do not reappear on the shared view.
async function deleteRowsNotIn(table: 'tiers' | 'tier_items', listId: string, keepIds: string[]) {
  const query = supabase.from(table).delete().eq('list_id', listId)
  const { error } = keepIds.length > 0
    ? await query.not('id', 'in', `(${keepIds.map((id) => `"${id.replaceAll('"', '\\"')}"`).join(',')})`)
    : await query
  if (error) throw error
}

export async function saveTierList(listId: string, snapshot: TierListSnapshot) {
  const owner = await ensureAnonymousUser()

  // Create the parent row first without touching is_public, so child rows satisfy their foreign key before sharing.
  const { error: listError } = await supabase
    .from('tier_lists')
    .upsert({ id: listId, user_id: owner.id, title: 'TierStudio template' }, { onConflict: 'id', ignoreDuplicates: true })
  if (listError) throw listError

  const tiers = snapshot.tierOrder.map((tierId, sortOrder) => {
    const tier = snapshot.tiersById[tierId]
    return { id: tier.id, name: tier.name, color: tier.color, list_id: listId, sort_order: sortOrder }
  })

  const positions = buildItemPositions(snapshot)
  const items = Object.values(snapshot.itemsById).map((item) => {
    const position = positions.get(item.id) ?? { tier_id: null, sort_order: 0 }
    return {
      id: item.id,
      list_id: listId,
      name: item.name,
      image_url: persistableImageUrl(item.imageUrl),
      tier_id: position.tier_id,
      sort_order: position.sort_order,
      crop_x: item.cropX,
      crop_y: item.cropY,
      zoom: item.zoom,
    }
  })

  if (tiers.length > 0) {
    const { error } = await supabase.from('tiers').upsert(tiers)
    if (error) throw error
  }
  if (items.length > 0) {
    const { error } = await supabase.from('tier_items').upsert(items)
    if (error) throw error
  }

  // Items reference tiers, so remove items before the tiers they may depend on.
  await deleteRowsNotIn('tier_items', listId, items.map((item) => item.id))
  await deleteRowsNotIn('tiers', listId, tiers.map((tier) => tier.id))
}
