import { QueryClientProvider } from '@tanstack/react-query';
import { StrictMode, useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import { RouterProvider } from 'react-router-dom';
import './index.css';
import { useLangStore } from './lib/i18n';
import { queryClient } from './lib/queryClient';
import { router } from './router';
import { applyScreenScale } from './lib/screenScale';

applyScreenScale();


function App() {
  const lang = useLangStore((s) => s.lang);
  useEffect(() => {
    document.documentElement.lang = lang;
    // Server error messages and computed labels follow the language, so refetch.
    queryClient.invalidateQueries();
  }, [lang]);
  // Keying on the language re-renders every component so t() picks up the new language.
  return (
    <div key={lang}>
      <RouterProvider router={router} />
    </div>
  );
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <App />
    </QueryClientProvider>
  </StrictMode>,
);
