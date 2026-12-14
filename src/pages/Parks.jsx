import { useSearchParams } from 'react-router-dom';
import SearchBar from '../components/SearchBar';
import ParkCard from '../components/ParkCard';
import { countries } from '../data/countries';
import useParks from '../hooks/useParks';

export default function Parks() {
  const { parks, loading, error } = useParks();

  const [params, setParams] = useSearchParams();

  const country = params.get('country') || '';

  const guests = Math.max(
    1,
    Math.min(12, Number(params.get('guests')) || 2)
  );

  const max = Math.max(
    0,
    Number(params.get('maxPrice')) || 0
  );

  const sort = params.get('sort') || 'name';

  const results = parks
    .filter(
      (park) =>
        (!country || park.country === country) &&
        Number(park.capacity) >= guests &&
        (!max || Number(park.price) <= max)
    )
    .sort((a, b) =>
      sort === 'price'
        ? Number(a.price) - Number(b.price)
        : a.name.localeCompare(b.name)
    );

  function update(key, value) {
    const next = new URLSearchParams(params);

    if (value) {
      next.set(key, value);
    } else {
      next.delete(key);
    }

    setParams(next, { replace: true });
  }

  return (
    <>
      <p className="muted">Home / Parken</p>

      <h1>Vind jouw vakantiepark.</h1>

      <SearchBar />

      <p className="notice">
        Parken en basisprijzen komen uit PostgreSQL.
        Dit overzicht controleert geen beschikbaarheid op datum.
        De definitieve prijs en beschikbaarheid worden bij het
        reserveren gecontroleerd.
      </p>

      <div className="layout">
        <aside className="panel">
          <h2>Filters</h2>

          <label>
            Land
            <select
              value={country}
              onChange={(event) =>
                update('country', event.target.value)
              }
            >
              <option value="">Alle landen</option>

              {Object.entries(countries).map(
                ([code, name]) => (
                  <option key={code} value={code}>
                    {name}
                  </option>
                )
              )}
            </select>
          </label>

          <label>
            Personen
            <input
              type="number"
              min="1"
              max="12"
              value={guests}
              onChange={(event) =>
                update('guests', event.target.value)
              }
            />
          </label>

          <label>
            Maximale basisprijs per nacht (€)
            <input
              type="number"
              min="0"
              step="1"
              value={max || ''}
              placeholder="Geen maximum"
              onChange={(event) =>
                update('maxPrice', event.target.value)
              }
            />
          </label>

          <label>
            Sorteren
            <select
              value={sort}
              onChange={(event) =>
                update('sort', event.target.value)
              }
            >
              <option value="name">Naam</option>
              <option value="price">Prijs: laag naar hoog</option>
            </select>
          </label>
        </aside>

        <section>
          {loading && (
            <p role="status">Parken laden…</p>
          )}

          {error && (
            <p className="notice" role="alert">
              {error}
            </p>
          )}

          {!loading && !error && (
            <h2 aria-live="polite">
              {results.length}{' '}
              {results.length === 1 ? 'park' : 'parken'} gevonden
            </h2>
          )}

          {results.map((park) => (
            <ParkCard
              key={park.id}
              park={park}
              query={params.toString()}
              horizontal
            />
          ))}

          {!loading && !error && results.length === 0 && (
            <p>Geen resultaten. Pas je filters aan.</p>
          )}
        </section>
      </div>
    </>
  );
}