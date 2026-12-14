import { useEffect, useState } from 'react';

export default function useApi(url) {
  const [state, setState] = useState({
    url: '',
    data: null,
    loading: true,
    error: '',
  });

  useEffect(() => {
    const controller = new AbortController();

    setState({
      url,
      data: null,
      loading: true,
      error: '',
    });

    async function load() {
      try {
        const response = await fetch(url, {
          signal: controller.signal,
        });

        let data;

        try {
          data = await response.json();
        } catch {
          throw new Error(
            'Geen geldig API-antwoord. Controleer de backend en Vite-proxy.'
          );
        }

        if (!response.ok) {
          throw new Error(
            data?.message || 'Gegevens ophalen mislukt.'
          );
        }

        if (!Array.isArray(data)) {
          throw new Error(
            'De API geeft geen geldige lijst terug.'
          );
        }

        if (!controller.signal.aborted) {
          setState({
            url,
            data,
            loading: false,
            error: '',
          });
        }
      } catch (error) {
        if (!controller.signal.aborted) {
          setState({
            url,
            data: null,
            loading: false,
            error: error.message,
          });
        }
      }
    }

    load();

    return () => controller.abort();
  }, [url]);

  if (state.url !== url) {
    return {
      data: null,
      loading: true,
      error: '',
    };
  }

  return state;
}