// Opens the "Add money" box. The server says how much is missing (402), so any
// button that costs a business money can offer to add it and then carry on.
import { ApiError } from './api';
import { useUI, type MoneyAsk } from '../store/ui';

export const addMoney = (ask: MoneyAsk = {}) => useUI.getState().setMoney(ask);

export function askForMoney(e: unknown, then?: MoneyAsk['then']): boolean {
  if (!(e instanceof ApiError) || e.status !== 402 || !e.short) return false;
  addMoney({ short: e.short, text: e.message, then });
  return true;
}
