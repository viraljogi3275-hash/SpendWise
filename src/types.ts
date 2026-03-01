export type TransactionType = 'income' | 'expense';

export interface Transaction {
  id: number;
  type: TransactionType;
  amount: number;
  category: string;
  description: string;
  date: string;
  currency: string;
  is_recurring: number;
  frequency: string | null;
  receipt_image: string | null;
  created_at: string;
}

export interface Category {
  id: number;
  name: string;
  type: TransactionType;
}

export const CURRENCIES = ['USD', 'EUR', 'GBP', 'INR', 'JPY', 'CAD', 'AUD'];
export const FREQUENCIES = ['daily', 'weekly', 'monthly'];
