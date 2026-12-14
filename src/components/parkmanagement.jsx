import { useEffect, useRef, useState } from 'react';
import '../styles/park-management.css';

const emptyPark = {
  name: '',
  country_id: '',
  region: '',
  description: '',
  address_line: '',
  postal_code: '',
  city: '',
  is_active: false,
};

const emptyUnit = {
  name: '',
  unit_number: '',
  type_name: '',
  description: '',
  max_guests: 4,
  bedrooms: 2,
  luxury_level: 1,
  pets_allowed: false,
  base_price_per_night: '',
  is_active: true,
};

export default function ParkManagement({
  request,
  onChanged,
}) {
  const requestRef = useRef(request);
  const changedRef = useRef(onChanged);
  const fileRef = useRef(null);

  const [lookup, setLookup] = useState({
    countries: [],
    parks: [],
    types: [],
  });

  const [park, setPark] = useState({ ...emptyPark });
  const [unit, setUnit] = useState({ ...emptyUnit });

  const [selectedPark, setSelectedPark] = useState('');
  const [images, setImages] = useState([]);
  const [files, setFiles] = useState([]);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  useEffect(() => {
    requestRef.current = request;
    changedRef.current = onChanged;
  }, [request, onChanged]);

  useEffect(() => {
    let cancelled = false;

    async function load() {
      try {
        const result = await requestRef.current(
          '/management/lookup'
        );

        if (!cancelled) setLookup(result);
      } catch (error) {
        if (!cancelled) setError(error.message);
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    load();

    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;

    setImages([]);
    setFiles([]);

    if (fileRef.current) {
      fileRef.current.value = '';
    }

    if (!selectedPark) return;

    async function loadImages() {
      try {
        const result = await requestRef.current(
          `/management/parks/${selectedPark}/images`
        );

        if (!cancelled) setImages(result);
      } catch (error) {
        if (!cancelled) setError(error.message);
      }
    }

    loadImages();

    return () => {
      cancelled = true;
    };
  }, [selectedPark]);

  function updatePark(field, value) {
    setPark((previous) => ({
      ...previous,
      [field]: value,
    }));
  }

  function updateUnit(field, value) {
    setUnit((previous) => ({
      ...previous,
      [field]: value,
    }));
  }

  async function refreshLookup() {
    const result = await requestRef.current(
      '/management/lookup'
    );

    setLookup(result);
  }

  async function refreshImages(parkId) {
    const result = await requestRef.current(
      `/management/parks/${parkId}/images`
    );

    setImages(result);
  }

  async function createPark(event) {
    event.preventDefault();

    if (busy) return;
    if (!window.confirm('Dit nieuwe park opslaan?')) return;

    setBusy(true);
    setError('');
    setMessage('');

    let created = false;

    try {
      const result = await requestRef.current(
        '/management/parks',
        {
          method: 'POST',
          body: JSON.stringify(park),
        }
      );

      created = true;

      setPark({ ...emptyPark });
      setSelectedPark(String(result.id));

      setMessage(
        `Park "${result.name}" aangemaakt. Voeg hieronder foto's en accommodaties toe.`
      );

      await refreshLookup();
      changedRef.current?.();
    } catch (error) {
      setError(
        created
          ? `Het park is aangemaakt, maar vernieuwen mislukt: ${error.message}. Maak het niet opnieuw aan.`
          : error.message
      );
    } finally {
      setBusy(false);
    }
  }

  async function createUnit(event) {
    event.preventDefault();

    if (busy || !selectedPark) return;

    if (
      !window.confirm(
        'Deze accommodatie toevoegen aan het geselecteerde park?'
      )
    ) {
      return;
    }

    setBusy(true);
    setError('');
    setMessage('');

    let created = false;

    try {
      const result = await requestRef.current(
        '/management/accommodations',
        {
          method: 'POST',
          body: JSON.stringify({
            ...unit,
            park_id: selectedPark,
          }),
        }
      );

      created = true;

      setUnit({ ...emptyUnit });

      setMessage(
        `Accommodatie "${result.name}" aangemaakt.`
      );

      await refreshLookup();
      changedRef.current?.();
    } catch (error) {
      setError(
        created
          ? `De accommodatie is opgeslagen, maar vernieuwen mislukt: ${error.message}. Voeg deze niet opnieuw toe.`
          : error.message
      );
    } finally {
      setBusy(false);
    }
  }

  function chooseFiles(event) {
    const selected = Array.from(
      event.target.files || []
    );

    setError('');

    if (
      selected.some(
        (file) =>
          ![
            'image/jpeg',
            'image/png',
            'image/webp',
          ].includes(file.type) ||
          file.size > 5 * 1024 * 1024
      )
    ) {
      setError(
        'Gebruik JPEG, PNG of WebP, maximaal 5 MB per bestand.'
      );

      setFiles([]);
      event.target.value = '';
      return;
    }

    setFiles(selected);
  }

  async function uploadImages() {
    if (busy || !selectedPark || !files.length) return;

    if (
      !window.confirm(
        `${files.length} afbeelding(en) uploaden?`
      )
    ) {
      return;
    }

    const parkId = selectedPark;
    const pendingFiles = [...files];

    let completed = 0;

    setBusy(true);
    setError('');
    setMessage('');

    try {
      for (const file of pendingFiles) {
        const body = new FormData();
        body.append('image', file);

        await requestRef.current(
          `/management/parks/${parkId}/images`,
          {
            method: 'POST',
            body,
          }
        );

        completed += 1;

        setFiles((previous) => previous.slice(1));

        setMessage(
          `${completed} van ${pendingFiles.length} afbeeldingen opgeslagen.`
        );
      }

      if (fileRef.current) {
        fileRef.current.value = '';
      }
    } catch (error) {
      setError(
        `${completed} afbeelding(en) opgeslagen. ${error.message}`
      );
    } finally {
      try {
        await refreshImages(parkId);
      } catch (error) {
        setError(
          (previous) =>
            `${previous ? `${previous} ` : ''}Galerij vernieuwen mislukt: ${error.message}`
        );
      }

      if (completed > 0) {
        changedRef.current?.();
      }

      setBusy(false);
    }
  }

  async function makeCover(imageId) {
    if (busy || !selectedPark) return;

    if (
      !window.confirm(
        'Deze afbeelding als omslagfoto gebruiken?'
      )
    ) {
      return;
    }

    setBusy(true);
    setError('');
    setMessage('');

    try {
      await requestRef.current(
        `/management/parks/${selectedPark}/images/${imageId}/cover`,
        {
          method: 'POST',
        }
      );

      setMessage('Omslagfoto ingesteld.');

      await refreshImages(selectedPark);
      changedRef.current?.();
    } catch (error) {
      setError(error.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="park-management">
      <h2>Parken en accommodaties toevoegen</h2>

      {loading && <p>Keuzelijsten laden…</p>}

      {error && (
        <p className="notice" role="alert">
          {error}
        </p>
      )}

      {message && <p role="status">{message}</p>}

      <details className="panel" open={!lookup.parks.length}>
        <summary>Nieuw park</summary>

        <form onSubmit={createPark}>
          <fieldset disabled={busy || loading}>
            <legend>Parkgegevens</legend>

            <label>
              Parknaam
              <input
                required
                maxLength={150}
                value={park.name}
                onChange={(event) =>
                  updatePark('name', event.target.value)
                }
              />
            </label>

            <label>
              Land
              <select
                required
                value={park.country_id}
                onChange={(event) =>
                  updatePark(
                    'country_id',
                    event.target.value
                  )
                }
              >
                <option value="">Kies een land</option>

                {lookup.countries.map((country) => (
                  <option
                    key={country.id}
                    value={country.id}
                  >
                    {country.name}
                  </option>
                ))}
              </select>
            </label>

            <label>
              Regio
              <input
                required
                maxLength={100}
                value={park.region}
                onChange={(event) =>
                  updatePark('region', event.target.value)
                }
              />
            </label>

            <label>
              Beschrijving
              <textarea
                rows={4}
                maxLength={10000}
                value={park.description}
                onChange={(event) =>
                  updatePark(
                    'description',
                    event.target.value
                  )
                }
              />
            </label>

            {[
              ['address_line', 'Adres', 500],
              ['postal_code', 'Postcode', 20],
              ['city', 'Plaats', 100],
            ].map(([field, label, maxLength]) => (
              <label key={field}>
                {label}
                <input
                  maxLength={maxLength}
                  value={park[field]}
                  onChange={(event) =>
                    updatePark(field, event.target.value)
                  }
                />
              </label>
            ))}

            <label className="check">
              <input
                type="checkbox"
                checked={park.is_active}
                onChange={(event) =>
                  updatePark(
                    'is_active',
                    event.target.checked
                  )
                }
              />
              Park actief
            </label>

            <p className="muted">
              Maak het park eerst aan. Voeg daarna foto's
              en accommodaties toe. Nieuwe parken staan
              standaard inactief.
            </p>

            <button className="button" type="submit">
              Park aanmaken
            </button>
          </fieldset>
        </form>
      </details>

      <div className="panel">
        <h3>Park selecteren</h3>

        <label>
          Foto's en accommodaties toevoegen aan
          <select
            value={selectedPark}
            disabled={busy || loading}
            onChange={(event) => {
              setError('');
              setMessage('');
              setSelectedPark(event.target.value);
            }}
          >
            <option value="">Kies een park</option>

            {lookup.parks.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
                {item.is_active ? '' : ' (inactief)'}
              </option>
            ))}
          </select>
        </label>
      </div>

      {selectedPark && (
        <>
          <section className="panel">
            <h3>Parkfoto's</h3>

            <label>
              Afbeeldingen vanaf je computer
              <input
                ref={fileRef}
                type="file"
                multiple
                accept="image/jpeg,image/png,image/webp"
                disabled={busy}
                onChange={chooseFiles}
              />
            </label>

            <p className="muted">
              Maximaal 5 MB per bestand en 20 afbeeldingen
              per park. Uploads worden één voor één
              opgeslagen.
            </p>

            <button
              className="button"
              type="button"
              disabled={busy || !files.length}
              onClick={uploadImages}
            >
              {busy
                ? 'Bezig…'
                : `${files.length} afbeelding(en) uploaden`}
            </button>

            <div className="management-gallery">
              {images.map((image) => (
                <article key={image.id}>
                  <img
                    src={image.image_url}
                    alt="Parkfoto"
                    loading="lazy"
                  />

                  <button
                    type="button"
                    disabled={busy || image.is_cover}
                    onClick={() => makeCover(image.id)}
                  >
                    {image.is_cover
                      ? 'Omslagfoto'
                      : 'Als omslagfoto gebruiken'}
                  </button>
                </article>
              ))}
            </div>
          </section>

          <section className="panel">
            <h3>Accommodatie toevoegen</h3>

            <form onSubmit={createUnit}>
              <fieldset disabled={busy}>
                <legend>Nieuwe fysieke unit</legend>

                {[
                  ['name', 'Naam', 150],
                  ['unit_number', 'Unitnummer', 30],
                  ['type_name', 'Accommodatietype', 100],
                ].map(([field, label, maxLength]) => (
                  <label key={field}>
                    {label}
                    <input
                      required
                      maxLength={maxLength}
                      list={
                        field === 'type_name'
                          ? 'management-types'
                          : undefined
                      }
                      value={unit[field]}
                      onChange={(event) =>
                        updateUnit(
                          field,
                          event.target.value
                        )
                      }
                    />
                  </label>
                ))}

                <datalist id="management-types">
                  {lookup.types.map((type) => (
                    <option
                      key={type.id}
                      value={type.name}
                    />
                  ))}
                </datalist>

                <label>
                  Beschrijving
                  <textarea
                    rows={3}
                    maxLength={10000}
                    value={unit.description}
                    onChange={(event) =>
                      updateUnit(
                        'description',
                        event.target.value
                      )
                    }
                  />
                </label>

                {[
                  ['max_guests', 'Maximaal personen', 1, 100],
                  ['bedrooms', 'Slaapkamers', 0, 100],
                  ['luxury_level', 'Luxeniveau', 1, 5],
                ].map(([field, label, min, max]) => (
                  <label key={field}>
                    {label}
                    <input
                      required
                      type="number"
                      min={min}
                      max={max}
                      step="1"
                      value={unit[field]}
                      onChange={(event) =>
                        updateUnit(
                          field,
                          event.target.value === ''
                            ? ''
                            : Number(event.target.value)
                        )
                      }
                    />
                  </label>
                ))}

                <label>
                  Basisprijs per nacht (€)
                  <input
                    required
                    type="number"
                    min="0"
                    max="99999999.99"
                    step="0.01"
                    value={unit.base_price_per_night}
                    onChange={(event) =>
                      updateUnit(
                        'base_price_per_night',
                        event.target.value
                      )
                    }
                  />
                </label>

                {[
                  ['pets_allowed', 'Huisdieren toegestaan'],
                  ['is_active', 'Accommodatie actief'],
                ].map(([field, label]) => (
                  <label className="check" key={field}>
                    <input
                      type="checkbox"
                      checked={unit[field]}
                      onChange={(event) =>
                        updateUnit(
                          field,
                          event.target.checked
                        )
                      }
                    />
                    {label}
                  </label>
                ))}

                <p className="muted">
                  Iedere fysieke woning krijgt een eigen
                  unitnummer. Gebruik bijvoorbeeld B-001,
                  B-002 en B-003 voor drie bungalows.
                </p>

                <button
                  className="button"
                  type="submit"
                >
                  Accommodatie toevoegen
                </button>
              </fieldset>
            </form>
          </section>
        </>
      )}
    </section>
  );
}