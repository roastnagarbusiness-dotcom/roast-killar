import { useEffect, useState } from 'react';
import { DEFAULT_APP_LOGO_URL } from '../types';
import { useAppConfig } from '../context/AppConfigContext';

interface AppLogoProps {
  className?: string;
  alt?: string;
  overrideSrc?: string;
}

export function AppLogo({
  className = 'w-8 h-8 rounded-lg object-cover',
  alt = 'ROAST KILLAR logo',
  overrideSrc,
}: AppLogoProps) {
  const { logoUrl } = useAppConfig();
  const targetSrc = overrideSrc || logoUrl || DEFAULT_APP_LOGO_URL;
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [targetSrc]);

  const effectiveSrc = failed ? DEFAULT_APP_LOGO_URL : targetSrc;

  return (
    <img
      src={effectiveSrc}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => {
        if (!failed && targetSrc !== DEFAULT_APP_LOGO_URL) {
          setFailed(true);
        }
      }}
      className={className}
    />
  );
}
