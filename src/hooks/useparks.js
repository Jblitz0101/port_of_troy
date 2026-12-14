import useApi from './useApi';

export default function useParks() {
  const { data, loading, error } = useApi('/api/parks');

  return {
    parks: data || [],
    loading,
    error,
  };
}