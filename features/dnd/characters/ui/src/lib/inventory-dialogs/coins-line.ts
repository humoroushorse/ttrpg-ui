import { DndCampaignModels } from '@ttrpg-ui/features/dnd/campaigns/models';

/** "10 gp, 5 sp", most valuable first; "nothing" for none */
export function coinsLine(coins: DndCampaignModels.Inventory.Currency): string {
  const parts = DndCampaignModels.Inventory.COINS.filter((coin) => (coins[coin] ?? 0) > 0).map(
    (coin) => `${coins[coin]} ${coin}`,
  );
  return parts.length ? parts.join(', ') : 'nothing';
}
