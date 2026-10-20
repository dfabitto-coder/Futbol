/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { createContext, useContext, useEffect, useState } from 'react';

export type SupportedCurrency = 'COP' | 'USD' | 'EUR';

export interface CurrencyOption {
  code: SupportedCurrency;
  label: string;
  symbol: string;
  locale: string;
  example: string;
}

export const CURRENCY_OPTIONS: CurrencyOption[] = [
  {
    code: 'COP',
    label: 'COP - Peso Colombiano (Por defecto)',
    symbol: '$',
    locale: 'es-CO',
    example: '$1.500.000',
  },
  {
    code: 'USD',
    label: 'USD - Dólar Estadounidense',
    symbol: '$',
    locale: 'en-US',
    example: '$1,500.00',
  },
  {
    code: 'EUR',
    label: 'EUR - Euro Europeo',
    symbol: '€',
    locale: 'es-ES',
    example: '1.500,00 €',
  },
];

const CURRENCY_STORAGE_KEY = 'kvantbet_currency';

export function normalizeCurrencyCode(raw?: string | null): SupportedCurrency {
  if (!raw) return 'COP';
  const upper = raw.trim().toUpperCase();
  if (upper === 'USD' || upper === 'US$' || upper === 'DÓLAR' || upper === 'DOLAR') return 'USD';
  if (upper === 'EUR' || upper === '€' || upper === 'EURO') return 'EUR';
  if (upper === 'COP' || upper === 'COL$' || upper === '$') return 'COP';
  return 'COP';
}

export function formatAmountWithCurrency(
  amount: number,
  currency: SupportedCurrency = 'COP',
  options?: { showSign?: boolean }
): string {
  const safeAmount = Number.isFinite(amount) ? amount : 0;
  const isNegative = safeAmount < 0;
  const absAmount = Math.abs(safeAmount);

  let formatted = '';
  try {
    if (currency === 'COP') {
      formatted = new Intl.NumberFormat('es-CO', {
        style: 'currency',
        currency: 'COP',
        minimumFractionDigits: 0,
        maximumFractionDigits: 0,
      })
        .format(Math.round(absAmount))
        .replace(/\$\s+/, '$');
    } else if (currency === 'USD') {
      formatted = new Intl.NumberFormat('en-US', {
        style: 'currency',
        currency: 'USD',
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      }).format(absAmount);
    } else {
      formatted = new Intl.NumberFormat('es-ES', {
        style: 'currency',
        currency: 'EUR',
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      }).format(absAmount);
    }
  } catch {
    formatted = `${currency} ${absAmount.toLocaleString()}`;
  }

  if (isNegative) {
    return `-${formatted}`;
  }
  if (options?.showSign && safeAmount > 0) {
    return `+${formatted}`;
  }
  return formatted;
}

interface CurrencyContextValue {
  currency: SupportedCurrency;
  setCurrency: (currency: SupportedCurrency) => void;
  formatCurrency: (amount: number, options?: { showSign?: boolean }) => string;
  currencyOptions: CurrencyOption[];
}

const CurrencyContext = createContext<CurrencyContextValue>({
  currency: 'COP',
  setCurrency: () => {},
  formatCurrency: (amount, options) => formatAmountWithCurrency(amount, 'COP', options),
  currencyOptions: CURRENCY_OPTIONS,
});

export const CurrencyProvider: React.FC<{
  children: React.ReactNode;
  initialCurrency?: string;
  onCurrencyChange?: (currency: SupportedCurrency) => void;
}> = ({ children, initialCurrency, onCurrencyChange }) => {
  const [currency, setCurrencyState] = useState<SupportedCurrency>(() => {
    try {
      const saved = localStorage.getItem(CURRENCY_STORAGE_KEY);
      if (saved === 'COP' || saved === 'USD' || saved === 'EUR') {
        return saved;
      }
      if (initialCurrency) {
        return normalizeCurrencyCode(initialCurrency);
      }
    } catch {
      // ignore storage errors
    }
    return 'COP';
  });

  useEffect(() => {
    try {
      localStorage.setItem(CURRENCY_STORAGE_KEY, currency);
    } catch {
      // ignore storage errors
    }
  }, [currency]);

  const handleSetCurrency = (next: SupportedCurrency) => {
    setCurrencyState(next);
    try {
      localStorage.setItem(CURRENCY_STORAGE_KEY, next);
    } catch {
      // ignore
    }
    if (onCurrencyChange) {
      onCurrencyChange(next);
    }
  };

  const formatCurrency = (amount: number, options?: { showSign?: boolean }) =>
    formatAmountWithCurrency(amount, currency, options);

  return (
    <CurrencyContext.Provider
      value={{
        currency,
        setCurrency: handleSetCurrency,
        formatCurrency,
        currencyOptions: CURRENCY_OPTIONS,
      }}
    >
      {children}
    </CurrencyContext.Provider>
  );
};

export function useCurrency(): CurrencyContextValue {
  return useContext(CurrencyContext);
}
