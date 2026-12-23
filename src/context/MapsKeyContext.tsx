import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { APIProvider } from '@vis.gl/react-google-maps';

interface MapsKeyState {
  apiKey: string;
  ready: boolean;
}

const MapsKeyContext = createContext<MapsKeyState>({ apiKey: '', ready: false });

let cachedMapsApiKey: string | null = null;
let mapsConfigPromise: Promise<string> | null = null;

function normalizeApiKey(raw: string | undefined): string {
  const trimmed = (raw || '').trim();
  if (!trimmed || /^(?:MY_|YOUR_|PLACEHOLDER|REPLACE)/i.test(trimmed)) {
    return '';
  }
  return trimmed;
}

function fetchMapsApiKey(): Promise<string> {
  if (cachedMapsApiKey !== null) {
    return Promise.resolve(cachedMapsApiKey);
  }
  if (!mapsConfigPromise) {
    mapsConfigPromise = fetch('/api/maps-config')
      .then(async (res) => {
        if (!res.ok) return { apiKey: '' };
        return (await res.json()) as { apiKey?: string };
      })
      .then((data) => {
        const key = normalizeApiKey(data.apiKey);
        cachedMapsApiKey = key;
        return key;
      })
      .catch(() => {
        // Leave empty; child map displays standard fallback message
        mapsConfigPromise = null;
        return '';
      });
  }
  return mapsConfigPromise;
}

export function MapsKeyProvider({ children }: { children: React.ReactNode }) {
  const envKey = normalizeApiKey(import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined);
  const initialKey = envKey || cachedMapsApiKey || '';
  const [apiKey, setApiKey] = useState<string>(initialKey);
  const [ready, setReady] = useState<boolean>(Boolean(envKey) || cachedMapsApiKey !== null);

  useEffect(() => {
    if (envKey) {
      setApiKey(envKey);
      setReady(true);
      return;
    }

    if (cachedMapsApiKey !== null) {
      setApiKey(cachedMapsApiKey);
      setReady(true);
      return;
    }

    let active = true;
    fetchMapsApiKey().then((resolvedKey) => {
      if (!active) return;
      setApiKey(resolvedKey);
      setReady(true);
    });

    return () => {
      active = false;
    };
  }, [envKey]);

  const contextValue = useMemo<MapsKeyState>(() => ({ apiKey, ready }), [apiKey, ready]);

  if (ready && apiKey) {
    return (
      <MapsKeyContext.Provider value={contextValue}>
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
    <MapsKeyContext.Provider value={contextValue}>
      {children}
    </MapsKeyContext.Provider>
  );
}

export function useMapsKeyState(): MapsKeyState {
  return useContext(MapsKeyContext);
}
