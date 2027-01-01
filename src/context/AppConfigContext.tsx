import { createContext, ReactNode, useContext, useEffect, useState } from 'react';
import { doc, onSnapshot } from 'firebase/firestore';
import { AppConfig, DEFAULT_APP_LOGO_URL } from '../types';
import { db } from '../lib/firebase';

interface AppConfigContextValue {
  logoUrl: string;
  customLogoUrl: string;
  loading: boolean;
}

const AppConfigContext = createContext<AppConfigContextValue>({
  logoUrl: DEFAULT_APP_LOGO_URL,
  customLogoUrl: '',
  loading: true,
});

function updateBrowserIcons(url: string) {
  if (typeof document === 'undefined') return;
  const href = url || DEFAULT_APP_LOGO_URL;

  const iconSelectors = ['link[rel="icon"]', 'link[rel="shortcut icon"]'];
  let updatedFavicon = false;
  for (const selector of iconSelectors) {
    const existing = document.querySelector<HTMLLinkElement>(selector);
    if (existing) {
      existing.href = href;
      if (href.startsWith('https://')) {
        existing.removeAttribute('type');
      } else if (href.endsWith('.svg')) {
        existing.type = 'image/svg+xml';
      } else {
        existing.type = 'image/png';
      }
      updatedFavicon = true;
    }
  }
  if (!updatedFavicon) {
    const link = document.createElement('link');
    link.rel = 'icon';
    link.href = href;
    document.head.appendChild(link);
  }

  let appleIcon = document.querySelector<HTMLLinkElement>('link[rel="apple-touch-icon"]');
  if (!appleIcon) {
    appleIcon = document.createElement('link');
    appleIcon.rel = 'apple-touch-icon';
    document.head.appendChild(appleIcon);
  }
  appleIcon.href = href;

  const ogImage = document.querySelector<HTMLMetaElement>('meta[property="og:image"]');
  if (ogImage) {
    ogImage.content = href;
  }
  const twitterImage = document.querySelector<HTMLMetaElement>('meta[name="twitter:image"]');
  if (twitterImage) {
    twitterImage.content = href;
  }
}

export function AppConfigProvider({ children }: { children: ReactNode }) {
  const [customLogoUrl, setCustomLogoUrl] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const configRef = doc(db, 'settings', 'appConfig');
    const unsub = onSnapshot(
      configRef,
      (snap) => {
        if (snap.exists()) {
          const data = snap.data() as Partial<AppConfig>;
          const nextUrl = typeof data.logoUrl === 'string' ? data.logoUrl.trim() : '';
          setCustomLogoUrl(nextUrl);
        } else {
          setCustomLogoUrl('');
        }
        setLoading(false);
      },
      (err) => {
        console.warn('AppConfig listener fallback to default logo:', err.message);
        setCustomLogoUrl('');
        setLoading(false);
      }
    );
    return () => unsub();
  }, []);

  const logoUrl = customLogoUrl || DEFAULT_APP_LOGO_URL;

  useEffect(() => {
    if (customLogoUrl) {
      updateBrowserIcons(customLogoUrl);
      return;
    }
    const favicon = document.querySelector<HTMLLinkElement>('link[rel="icon"]');
    if (favicon) {
      favicon.href = '/favicon-64x64.png';
      favicon.type = 'image/png';
    }
    const shortcutIcon = document.querySelector<HTMLLinkElement>('link[rel="shortcut icon"]');
    if (shortcutIcon) {
      shortcutIcon.href = '/favicon-64x64.png';
      shortcutIcon.type = 'image/png';
    }
    const appleIcon = document.querySelector<HTMLLinkElement>('link[rel="apple-touch-icon"]');
    if (appleIcon) {
      appleIcon.href = '/apple-touch-icon.png';
    }
    const ogImage = document.querySelector<HTMLMetaElement>('meta[property="og:image"]');
    if (ogImage) {
      ogImage.content = '/pwa-512x512.png';
    }
    const twitterImage = document.querySelector<HTMLMetaElement>('meta[name="twitter:image"]');
    if (twitterImage) {
      twitterImage.content = '/pwa-512x512.png';
    }
  }, [customLogoUrl]);

  return (
    <AppConfigContext.Provider value={{ logoUrl, customLogoUrl, loading }}>
      {children}
    </AppConfigContext.Provider>
  );
}

export function useAppConfig() {
  return useContext(AppConfigContext);
}
