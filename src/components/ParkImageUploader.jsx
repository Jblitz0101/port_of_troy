import { useRef, useState } from 'react';
import '../styles/park-image-upload.css';

export default function ParkImageUploader({
  parkId,
  imageUrl,
  request,
  onUploaded,
  disabled = false,
}) {
  const fileInput = useRef(null);

  const [file, setFile] = useState(null);
  const [uploading, setUploading] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  function selectFile(event) {
    setMessage('');
    setError('');

    const selected = event.target.files?.[0];

    if (!selected) {
      setFile(null);
      return;
    }

    const allowedTypes = [
      'image/jpeg',
      'image/png',
      'image/webp',
    ];

    if (!allowedTypes.includes(selected.type)) {
      setError('Kies een JPEG-, PNG- of WebP-afbeelding.');
      setFile(null);
      event.target.value = '';
      return;
    }

    if (selected.size > 5 * 1024 * 1024) {
      setError('De afbeelding mag maximaal 5 MB groot zijn.');
      setFile(null);
      event.target.value = '';
      return;
    }

    setFile(selected);
  }

  async function uploadImage() {
    if (!file || uploading || disabled) return;

    if (
      !window.confirm(
        'Deze afbeelding uploaden en instellen als parkfoto?'
      )
    ) {
      return;
    }

    setUploading(true);
    setMessage('');
    setError('');

    try {
      const body = new FormData();
      body.append('image', file);

      const result = await request(
        `/parks/${parkId}/image`,
        {
          method: 'POST',
          body,
        }
      );

      onUploaded(result.image_url);

      setMessage('Afbeelding opgeslagen.');
      setFile(null);

      if (fileInput.current) {
        fileInput.current.value = '';
      }
    } catch (error) {
      setError(error.message);
    } finally {
      setUploading(false);
    }
  }

  return (
    <div className="park-image-upload">
      <h4>Parkfoto</h4>

      {imageUrl && (
        <img
          src={imageUrl}
          alt="Huidige parkfoto"
          className="park-image-upload-preview"
        />
      )}

      <label>
        Kies een afbeelding
        <input
          ref={fileInput}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          disabled={uploading || disabled}
          onChange={selectFile}
        />
      </label>

      <p className="muted">
        JPEG, PNG of WebP. Maximaal 5 MB.
      </p>

      <button
        className="button"
        type="button"
        disabled={!file || uploading || disabled}
        onClick={uploadImage}
      >
        {uploading ? 'Uploaden…' : 'Afbeelding uploaden'}
      </button>

      {message && <p role="status">{message}</p>}

      {error && (
        <p className="notice" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}