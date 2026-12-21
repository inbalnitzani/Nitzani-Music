import React from 'react';
import { CacheProvider } from '@emotion/react';
import createCache from '@emotion/cache';
import { prefixer } from 'stylis';
import rtlPlugin from '@mui/stylis-plugin-rtl';
import { ThemeProvider, createTheme } from '@mui/material/styles';

// Create rtl cache
const rtlCache = createCache({
  key: 'muirtl',
  stylisPlugins: [prefixer, rtlPlugin],
});

// Create ltr cache
const ltrCache = createCache({
  key: 'muiltr',
  stylisPlugins: [prefixer],
});

// Site colours and shapes for MUI parts (filter fields, pagination), so they match
// the rest of the site instead of MUI's default blue.
const shared = {
  palette: {
    primary: { main: '#e20a17', dark: '#a50812', light: '#fbeae7' },
    text: { primary: '#171412', secondary: '#857c75' },
    divider: '#e4ded7',
  },
  shape: { borderRadius: 8 },
  typography: { fontFamily: "'Rubik', system-ui, sans-serif" },
};
const rtlTheme = createTheme({ ...shared, direction: 'rtl' });
const ltrTheme = createTheme({ ...shared, direction: 'ltr' });

interface RTLProviderProps {
  children: React.ReactNode;
  isRTL: boolean;
}

export function RTLProvider({ children, isRTL }: RTLProviderProps) {
  const cache = isRTL ? rtlCache : ltrCache;
  const theme = isRTL ? rtlTheme : ltrTheme;

  return (
    <CacheProvider value={cache}>
      <ThemeProvider theme={theme}>
        {children}
      </ThemeProvider>
    </CacheProvider>
  );
}
