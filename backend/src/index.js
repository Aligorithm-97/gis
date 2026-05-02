import cors from 'cors';
import dotenv from 'dotenv';
import express from 'express';
import pg from 'pg';

dotenv.config();

const app = express();
const port = Number(process.env.PORT || 3001);
const geoserverWfsUrl = process.env.GEOSERVER_WFS_URL || 'http://localhost:8080/geoserver/cbs/ows';

const pool = new pg.Pool({
  connectionString: process.env.DATABASE_URL || 'postgres://cbs:cbs@localhost:5432/cbs',
});

const allowedWfsParams = new Set([
  'service',
  'version',
  'request',
  'typeName',
  'typenames',
  'typeNames',
  'outputFormat',
  'srsName',
  'bbox',
  'cql_filter',
  'CQL_FILTER',
  'propertyName',
  'propertyname',
  'maxFeatures',
  'count',
  'startIndex',
  'sortBy',
  'filter',
  'featureID',
]);

app.use(cors());
app.use(express.json({ limit: '2mb' }));

function appendAllowedWfsParams(url, query) {
  for (const [key, value] of Object.entries(query)) {
    if (!allowedWfsParams.has(key)) continue;
    if (Array.isArray(value)) {
      value.forEach((item) => url.searchParams.append(key, String(item)));
    } else {
      url.searchParams.set(key, String(value));
    }
  }
}

async function proxyWfs(req, res, next, defaults = {}) {
  try {
    const url = new URL(geoserverWfsUrl);

    for (const [key, value] of Object.entries(defaults)) {
      url.searchParams.set(key, value);
    }

    appendAllowedWfsParams(url, req.query);

    const response = await fetch(url);
    const body = await response.text();

    res.status(response.status);
    res.type(response.headers.get('content-type') || 'application/json');
    res.send(body);
  } catch (error) {
    next(error);
  }
}

app.get('/api/health', async (_req, res, next) => {
  try {
    const result = await pool.query('SELECT PostGIS_Version() AS postgis_version');
    res.json({
      ok: true,
      postgisVersion: result.rows[0].postgis_version,
      geoserverWfsUrl,
    });
  } catch (error) {
    next(error);
  }
});

app.get('/api/parcels', async (_req, res, next) => {
  try {
    const result = await pool.query(`
      SELECT
        id,
        parcel_no AS "parcelNo",
        parent_id AS "parentId",
        level,
        min_zoom AS "minZoom",
        owner_name AS "ownerName",
        land_use AS "landUse",
        area_m2 AS "areaM2",
        district,
        city,
        ST_AsGeoJSON(geom)::json AS geometry
      FROM cbs.parcels
      ORDER BY parcel_no
    `);

    res.json(result.rows);
  } catch (error) {
    next(error);
  }
});

app.get('/api/parcels/:id', async (req, res, next) => {
  try {
    const id = Number(req.params.id);

    if (!Number.isInteger(id)) {
      res.status(400).json({ message: 'Parsel id sayisal olmalidir.' });
      return;
    }

    const result = await pool.query(
      `
        SELECT
          id,
          parcel_no AS "parcelNo",
          parent_id AS "parentId",
          level,
          min_zoom AS "minZoom",
          owner_name AS "ownerName",
          land_use AS "landUse",
          area_m2 AS "areaM2",
          district,
          city,
          ST_Area(geom::geography)::numeric(12, 2) AS "calculatedAreaM2",
          ST_AsGeoJSON(geom)::json AS geometry
        FROM cbs.parcels
        WHERE id = $1
      `,
      [id],
    );

    if (result.rowCount === 0) {
      res.status(404).json({ message: 'Parsel bulunamadi.' });
      return;
    }

    res.json(result.rows[0]);
  } catch (error) {
    next(error);
  }
});

app.post('/api/parcels', async (req, res, next) => {
  try {
    const {
      parcelNo,
      parentId = null,
      level = 0,
      minZoom = 17,
      ownerName = 'Yeni Malik',
      landUse = 'Konut',
      district = 'Cankaya',
      city = 'Ankara',
      geometry,
    } = req.body;

    if (!geometry || !['Polygon', 'MultiPolygon'].includes(geometry.type)) {
      res.status(400).json({ message: 'GeoJSON Polygon veya MultiPolygon gerekli.' });
      return;
    }

    const safeParcelNo = parcelNo?.trim() || `DRW-${Date.now()}`;
    const geometryText = JSON.stringify(geometry);

    const result = await pool.query(
      `
        WITH input AS (
          SELECT
            ST_Multi(
              ST_CollectionExtract(
                ST_MakeValid(ST_SetSRID(ST_GeomFromGeoJSON($9), 4326)),
                3
              )
            )::geometry(MultiPolygon, 4326) AS geom
        )
        INSERT INTO cbs.parcels (
          parcel_no,
          parent_id,
          level,
          min_zoom,
          owner_name,
          land_use,
          area_m2,
          district,
          city,
          geom
        )
        SELECT
          $1,
          $2,
          $3,
          $4,
          $5,
          $6,
          ST_Area(geom::geography)::numeric(12, 2),
          $7,
          $8,
          geom
        FROM input
        WHERE NOT ST_IsEmpty(geom)
        RETURNING
          id,
          parcel_no AS "parcelNo",
          parent_id AS "parentId",
          level,
          min_zoom AS "minZoom",
          owner_name AS "ownerName",
          land_use AS "landUse",
          area_m2 AS "areaM2",
          district,
          city,
          ST_AsGeoJSON(geom)::json AS geometry
      `,
      [
        safeParcelNo,
        parentId,
        Number(level),
        Number(minZoom),
        ownerName,
        landUse,
        district,
        city,
        geometryText,
      ],
    );

    if (result.rowCount === 0) {
      res.status(400).json({ message: 'Cizilen geometri poligon olarak kaydedilemedi.' });
      return;
    }

    res.status(201).json(result.rows[0]);
  } catch (error) {
    if (error.code === '23505') {
      res.status(409).json({ message: 'Bu parsel no zaten kullaniliyor.' });
      return;
    }

    next(error);
  }
});

app.get('/ws/wfs', (req, res, next) => {
  proxyWfs(req, res, next, {
    service: 'WFS',
    version: '1.0.0',
    request: 'GetFeature',
    outputFormat: 'application/json',
  });
});

app.get('/ws/layers/:layerName/features', (req, res, next) => {
  proxyWfs(req, res, next, {
    service: 'WFS',
    version: '1.0.0',
    request: 'GetFeature',
    typeName: `cbs:${req.params.layerName}`,
    outputFormat: 'application/json',
  });
});

app.get('/api/wfs', (req, res, next) => {
  proxyWfs(req, res, next, {
    service: 'WFS',
    version: '1.0.0',
    request: 'GetFeature',
    outputFormat: 'application/json',
  });
});

app.use((error, _req, res, _next) => {
  console.error(error);
  res.status(500).json({ message: 'Beklenmeyen bir hata olustu.' });
});

app.listen(port, () => {
  console.log(`CBS backend listening on ${port}`);
});
