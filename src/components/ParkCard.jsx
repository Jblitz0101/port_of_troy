import { useState } from 'react';
import { Link } from 'react-router-dom';
import { countries } from '../data/countries';
import { money } from '../utils/format';
import '../styles/park-card.css';

export default function ParkCard({
  park,
  query = '',
  horizontal = false,
}) {
  const [failedUrl, setFailedUrl] = useState(null);

  const showImage =
    park.image_url && failedUrl !== park.image_url;

  return (
  <article className={`card${horizontal ? ' result' : ''}`}>
    <div
      className={`park-cover${
        showImage ? '' : ` art ${park.tone || 'forest'}`
      }`}
    >
      {showImage && (
        <img
          src={park.image_url}
          alt={park.name}
          className="park-cover-image"
          loading="lazy"
          onError={() => setFailedUrl(park.image_url)}
        />
      )}
    </div>

      <div className="pad">
        <p className="muted">
          {park.region} ·{' '}
          {countries[park.country] || park.country}
        </p>

        <h3>{park.name}</h3>

        <p>{park.description}</p>

        <p>Tot {park.capacity} personen</p>

        <div className="card-bottom">
          <span>
            Basisprijs vanaf{' '}
            <strong>{money(park.price)}</strong> / nacht
          </span>

          <Link
            className="text-link"
            to={`/parken/${park.id}${
              query ? `?${query}` : ''
            }`}
          >
            Bekijk park →
          </Link>
        </div>
      </div>
    </article>
  );
}