import React, { createContext, useContext, useEffect, useState } from 'react';
import { APIProvider } from '@vis.gl/react-google-maps';

interface MapsKeyState {
  apiKey: string;
  ready: boolean;
}

const MapsKeyContext = createContext<MapsKeyState>({ apiKey: '', ready: false });

export function MapsKeyProvider({ children }: { children: React.ReactNode }) {
  const envKey = (import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined)?.trim() || '';
  const [apiKey, setApiKey] = useState<string>(envKey);
  const [ready, setReady] = useState<boolean>(Boolean(envKey));

  useEffect(() => {
    if (envKey) {
      setApiKey(envKey);
      setReady(true);
      return;
    }

    let active = true;
    fetch('/api/maps-config')
      .then(async (res) => {
        if (!res.ok) return { apiKey: '' };
        return (await res.json()) as { apiKey?: string };
      })
      .then((data) => {
        if (!active) return;
        setApiKey((data.apiKey || '').trim());
      })
      .catch(() => {
        // Leave empty; child map displays standard fallback message
      })
      .finally(() => {
        if (active) setReady(true);
      });

    return () => {
      active = false;
    };
  }, [envKey]);

  if (ready && apiKey) {
    return (
      <MapsKeyContext.Provider value={{ apiKey, ready }}>
        <APIProvider
          apiKey={apiKey}
          libraries={['marker']}
          language="en"
          region="US"
        >
          {children}
        </APIProvider>
      </MapsKeyContext.Provider>
    );
  }

  return (
    <MapsKeyContext.Provider value={{ apiKey, ready }}>
      {children}
    </MapsKeyContext.Provider>
  );
}

export function useMapsKeyState(): MapsKeyState {
  return useContext(MapsKeyContext);
}
