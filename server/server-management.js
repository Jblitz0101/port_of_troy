import express from 'express';
import multer from 'multer';
import sharp from 'sharp';
import { randomUUID } from 'node:crypto';
import { mkdir, writeFile, unlink } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

export const parkImagesDirectory = fileURLToPath(
  new URL('./uploads/parks/', import.meta.url)
);

function problem(message, status = 400) {
  return Object.assign(new Error(message), { status });
}

function id(value) {
  const text = String(value ?? '');

  if (
    !/^[1-9]\d{0,18}$/.test(text) ||
    BigInt(text) > 9223372036854775807n
  ) {
    throw problem('Ongeldig ID.');
  }

  return text;
}

function text(value, label, max, required = true) {
  if (typeof value !== 'string') {
    throw problem(`${label} is ongeldig.`);
  }

  const result = value.trim();

  if ((required && !result) || result.length > max) {
    throw problem(`${label}: maximaal ${max} tekens.`);
  }

  return result;
}

function integer(value, label, min, max) {
  if (
    !Number.isInteger(value) ||
    value < min ||
    value > max
  ) {
    throw problem(`${label}: kies ${min} tot ${max}.`);
  }

  return value;
}

function boolean(value, label) {
  if (typeof value !== 'boolean') {
    throw problem(`${label} is ongeldig.`);
  }

  return value;
}

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 5 * 1024 * 1024,
    files: 1,
    fields: 0,
    parts: 1,
  },
});

function receiveImage(req, res, next) {
  upload.single('image')(req, res, (error) => {
    if (!error) return next();

    next(
      problem(
        error.code === 'LIMIT_FILE_SIZE'
          ? 'Een afbeelding mag maximaal 5 MB zijn.'
          : 'Upload één afbeelding per verzoek.'
      )
    );
  });
}

export default function createManagementRouter(pool) {
  const router = express.Router();

  router.get('/management/lookup', async (req, res, next) => {
    try {
      const [countries, parks, types] = await Promise.all([
        pool.query(`
          SELECT id, code, name
          FROM countries
          ORDER BY name
        `),
        pool.query(`
          SELECT
            p.id,
            p.name,
            p.image_url,
            p.is_active,
            r.name AS region,
            c.name AS country
          FROM parks p
          JOIN regions r ON r.id = p.region_id
          JOIN countries c ON c.id = r.country_id
          ORDER BY p.name
        `),
        pool.query(`
          SELECT id, name
          FROM accommodation_types
          ORDER BY name
        `),
      ]);

      res.json({
        countries: countries.rows,
        parks: parks.rows,
        types: types.rows,
      });
    } catch (error) {
      next(error);
    }
  });

  router.post('/management/parks', async (req, res, next) => {
    let client;

    try {
      const body = req.body ?? {};

      const name = text(body.name, 'Parknaam', 150);
      const countryId = id(body.country_id);
      const region = text(body.region, 'Regio', 100);

      const description = text(
        body.description ?? '',
        'Beschrijving',
        10000,
        false
      );

      const address = text(
        body.address_line ?? '',
        'Adres',
        500,
        false
      );

      const postalCode = text(
        body.postal_code ?? '',
        'Postcode',
        20,
        false
      );

      const city = text(
        body.city ?? '',
        'Plaats',
        100,
        false
      );

      const active = boolean(body.is_active, 'Actief');

      const baseSlug =
        name
          .normalize('NFKD')
          .replace(/[\u0300-\u036f]/g, '')
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/^-|-$/g, '')
          .slice(0, 130) || 'park';

      const slug = `${baseSlug}-${randomUUID()}`;

      client = await pool.connect();
      await client.query('BEGIN');

      const country = await client.query(
        'SELECT id FROM countries WHERE id = $1',
        [countryId]
      );

      if (!country.rowCount) {
        throw problem('Land niet gevonden.');
      }

      const regionResult = await client.query(
        `
          INSERT INTO regions (country_id, name)
          VALUES ($1, $2)
          ON CONFLICT (country_id, name)
          DO UPDATE SET name = EXCLUDED.name
          RETURNING id
        `,
        [countryId, region]
      );

      const result = await client.query(
        `
          INSERT INTO parks (
            region_id,
            name,
            slug,
            description,
            address_line,
            postal_code,
            city,
            is_active
          )
          VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
          RETURNING id, name
        `,
        [
          regionResult.rows[0].id,
          name,
          slug,
          description,
          address,
          postalCode,
          city,
          active,
        ]
      );

      await client.query('COMMIT');

      res.status(201).json(result.rows[0]);
    } catch (error) {
      if (client) {
        await client.query('ROLLBACK').catch(() => {});
      }

      next(error);
    } finally {
      client?.release();
    }
  });

  router.post(
    '/management/accommodations',
    async (req, res, next) => {
      let client;

      try {
        const body = req.body ?? {};

        const parkId = id(body.park_id);
        const name = text(body.name, 'Naam', 150);
        const unit = text(body.unit_number, 'Unitnummer', 30);
        const typeName = text(body.type_name, 'Type', 100);

        const description = text(
          body.description ?? '',
          'Beschrijving',
          10000,
          false
        );

        const guests = integer(
          body.max_guests,
          'Personen',
          1,
          100
        );

        const bedrooms = integer(
          body.bedrooms,
          'Slaapkamers',
          0,
          100
        );

        const luxury = integer(
          body.luxury_level,
          'Luxeniveau',
          1,
          5
        );

        const pets = boolean(
          body.pets_allowed,
          'Huisdieren'
        );

        const active = boolean(body.is_active, 'Actief');

        const price = String(
          body.base_price_per_night ?? ''
        );

        if (!/^\d{1,8}(\.\d{1,2})?$/.test(price)) {
          throw problem(
            'Gebruik een prijs met maximaal twee decimalen.'
          );
        }

        client = await pool.connect();
        await client.query('BEGIN');

        const park = await client.query(
          'SELECT id FROM parks WHERE id = $1',
          [parkId]
        );

        if (!park.rowCount) {
          throw problem('Park niet gevonden.', 404);
        }

        const type = await client.query(
          `
            INSERT INTO accommodation_types (name)
            VALUES ($1)
            ON CONFLICT (name)
            DO UPDATE SET name = EXCLUDED.name
            RETURNING id
          `,
          [typeName]
        );

        const result = await client.query(
          `
            INSERT INTO accommodations (
              park_id,
              accommodation_type_id,
              unit_number,
              name,
              description,
              max_guests,
              bedrooms,
              luxury_level,
              pets_allowed,
              base_price_per_night,
              is_active
            )
            VALUES (
              $1, $2, $3, $4, $5, $6,
              $7, $8, $9, $10, $11
            )
            RETURNING id, name, unit_number
          `,
          [
            parkId,
            type.rows[0].id,
            unit,
            name,
            description,
            guests,
            bedrooms,
            luxury,
            pets,
            price,
            active,
          ]
        );

        await client.query('COMMIT');

        res.status(201).json(result.rows[0]);
      } catch (error) {
        if (client) {
          await client.query('ROLLBACK').catch(() => {});
        }

        if (error.code === '23505') {
          return next(
            problem(
              'Dit unitnummer bestaat al binnen dit park.',
              409
            )
          );
        }

        next(error);
      } finally {
        client?.release();
      }
    }
  );

  router.get(
    '/management/parks/:id/images',
    async (req, res, next) => {
      try {
        const parkId = id(req.params.id);

        const result = await pool.query(
          `
            SELECT
              i.id,
              i.image_url,
              (i.image_url = p.image_url) AS is_cover
            FROM park_images i
            JOIN parks p ON p.id = i.park_id
            WHERE i.park_id = $1
            ORDER BY i.created_at, i.id
          `,
          [parkId]
        );

        res.json(result.rows);
      } catch (error) {
        next(error);
      }
    }
  );

  // The second path also supports your existing uploader.
  router.post(
    [
      '/management/parks/:id/images',
      '/parks/:id/image',
    ],
    receiveImage,
    async (req, res, next) => {
      let client;
      let savedFile;
      let committed = false;

      try {
        const parkId = id(req.params.id);

        if (!req.file) {
          throw problem('Kies een afbeelding.');
        }

        let buffer;

        try {
          const image = sharp(req.file.buffer, {
            limitInputPixels: 25000000,
            failOn: 'error',
          });

          const metadata = await image.metadata();

          if (
            !['jpeg', 'png', 'webp'].includes(
              metadata.format
            )
          ) {
            throw new Error('Unsupported image');
          }

          buffer = await image
            .rotate()
            .resize({
              width: 2000,
              height: 1400,
              fit: 'inside',
              withoutEnlargement: true,
            })
            .flatten({ background: '#ffffff' })
            .jpeg({ quality: 85 })
            .toBuffer();
        } catch {
          throw problem(
            'Gebruik een geldige JPEG-, PNG- of WebP-afbeelding van maximaal 25 miljoen pixels.'
          );
        }

        client = await pool.connect();
        await client.query('BEGIN');

        const park = await client.query(
          `
            SELECT id, image_url
            FROM parks
            WHERE id = $1
            FOR UPDATE
          `,
          [parkId]
        );

        if (!park.rowCount) {
          throw problem('Park niet gevonden.', 404);
        }

        const count = await client.query(
          `
            SELECT COUNT(*)::int AS total
            FROM park_images
            WHERE park_id = $1
          `,
          [parkId]
        );

        if (count.rows[0].total >= 20) {
          throw problem(
            'Maximaal 20 afbeeldingen per park.'
          );
        }

        await mkdir(parkImagesDirectory, {
          recursive: true,
        });

        const filename = `${randomUUID()}.jpg`;

        savedFile = path.join(
          parkImagesDirectory,
          filename
        );

        await writeFile(savedFile, buffer, {
          flag: 'wx',
        });

        const imageUrl =
          `/api/uploads/parks/${filename}`;

        await client.query(
          `
            INSERT INTO park_images (
              park_id,
              image_url
            )
            VALUES ($1, $2)
          `,
          [parkId, imageUrl]
        );

        const replaceCover =
          req.path.startsWith('/parks/') ||
          !park.rows[0].image_url;

        if (replaceCover) {
          await client.query(
            `
              UPDATE parks
              SET image_url = $1
              WHERE id = $2
            `,
            [imageUrl, parkId]
          );
        }

        await client.query('COMMIT');
        committed = true;

        res.status(201).json({
          image_url: imageUrl,
          message: 'Afbeelding opgeslagen.',
        });
      } catch (error) {
        if (client) {
          await client.query('ROLLBACK').catch(() => {});
        }

        next(error);
      } finally {
        client?.release();

        if (savedFile && !committed) {
          await unlink(savedFile).catch(() => {});
        }
      }
    }
  );

  router.post(
    '/management/parks/:id/images/:imageId/cover',
    async (req, res, next) => {
      try {
        const parkId = id(req.params.id);
        const imageId = id(req.params.imageId);

        const result = await pool.query(
          `
            UPDATE parks p
            SET image_url = i.image_url
            FROM park_images i
            WHERE p.id = $1
              AND i.park_id = p.id
              AND i.id = $2
            RETURNING p.image_url
          `,
          [parkId, imageId]
        );

        if (!result.rowCount) {
          throw problem('Afbeelding niet gevonden.', 404);
        }

        res.json(result.rows[0]);
      } catch (error) {
        next(error);
      }
    }
  );

  return router;
}