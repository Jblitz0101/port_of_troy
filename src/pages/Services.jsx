import { Link, useSearchParams } from 'react-router-dom';
import useApi from '../hooks/useApi';

const labels = {
  restaurant: 'Restaurants',
  wellness: 'Wellness',
  activity: 'Activiteiten',
  butler: 'Butler',
  medical: 'Medische service',
  other: 'Overig',
};

const bookable = {
  restaurant: 'Tafel reserveren',
  butler: 'Aanvraag doen',
};

export default function Services() {
  const [params] = useSearchParams();

  const category = params.get('category') || '';
  const park = params.get('park') || '';

  const { data, loading, error } = useApi('/api/bookings/services');

  const services = (data || []).filter(
    (item) => !park || String(item.park_id) === park
  );

  const categories = [...new Set(services.map((item) => item.category))];

  const filtered = services.filter(
    (item) => !category || item.category === category
  );

  function categoryLink(value) {
    const next = new URLSearchParams(params);

    if (value) {
      next.set('category', value);
    } else {
      next.delete('category');
    }

    const query = next.toString();

    return `/services${query ? `?${query}` : ''}`;
  }

  return (
    <>
      <h1>Maak je vakantie compleet.</h1>

      <nav className="tabs" aria-label="Servicecategorieën">
        <Link to={categoryLink('')}>Alles</Link>

        {categories.map((value) => (
          <Link key={value} to={categoryLink(value)}>
            {labels[value] || value}
          </Link>
        ))}
      </nav>

      <p className="muted">
        Een tafel in het restaurant reserveer je direct online. Een butler vraag je aan en het park
        bevestigt je aanvraag.
      </p>

      {loading && <p role="status">Services laden…</p>}

      {error && (
        <p className="notice" role="alert">
          {error}
        </p>
      )}

      <div className="grid two">
        {filtered.map((service) => (
          <article className="card" key={service.id}>
            <div className="pad">
              <p className="muted">
                {service.park_name} · {labels[service.category] || service.category}
              </p>

              <h2>{service.name}</h2>

              <p>{service.description}</p>

              {service.contact_phone && <p>Telefoon: {service.contact_phone}</p>}

              {bookable[service.category] && (
                <Link className="button" to={`/services/reserveren/${service.id}`}>
                  {bookable[service.category]}
                </Link>
              )}
            </div>
          </article>
        ))}
      </div>

      {!loading && !error && filtered.length === 0 && (
        <p>Geen actieve services gevonden voor deze selectie.</p>
      )}
    </>
  );
}