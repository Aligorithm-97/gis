CREATE EXTENSION IF NOT EXISTS postgis;

CREATE SCHEMA IF NOT EXISTS cbs;

DROP TABLE IF EXISTS cbs.parcels;

CREATE TABLE cbs.parcels (
  id SERIAL PRIMARY KEY,
  parcel_no TEXT NOT NULL UNIQUE,
  parent_id INTEGER REFERENCES cbs.parcels(id) ON DELETE SET NULL,
  level INTEGER NOT NULL DEFAULT 0,
  min_zoom INTEGER NOT NULL DEFAULT 14,
  owner_name TEXT NOT NULL,
  land_use TEXT NOT NULL,
  area_m2 NUMERIC(12, 2) NOT NULL,
  district TEXT NOT NULL,
  city TEXT NOT NULL,
  geom geometry(MultiPolygon, 4326) NOT NULL
);

INSERT INTO cbs.parcels (id, parcel_no, parent_id, level, min_zoom, owner_name, land_use, area_m2, district, city, geom)
VALUES
  (
    1,
    'ANK-001',
    NULL,
    0,
    14,
    'Ali Temurtas',
    'Konut',
    19860.00,
    'Cankaya',
    'Ankara',
    ST_Multi(ST_GeomFromText('POLYGON((32.8420 39.9200,32.8442 39.9200,32.8442 39.9216,32.8420 39.9216,32.8420 39.9200))', 4326))
  ),
  (
    2,
    'ANK-002',
    NULL,
    0,
    14,
    'Mehmet Kaya',
    'Ticaret',
    14650.00,
    'Cankaya',
    'Ankara',
    ST_Multi(ST_GeomFromText('POLYGON((32.8440 39.9195,32.8455 39.9197,32.8453 39.9208,32.8443 39.9210,32.8438 39.9202,32.8440 39.9195))', 4326))
  ),
  (
    3,
    'ANK-003',
    NULL,
    0,
    14,
    'CBS Demo Belediyesi',
    'Park',
    24750.00,
    'Cankaya',
    'Ankara',
    ST_GeomFromText('MULTIPOLYGON(((32.8414 39.9180,32.8428 39.9180,32.8428 39.9190,32.8414 39.9190,32.8414 39.9180)),((32.8430 39.9182,32.8436 39.9182,32.8436 39.9192,32.8430 39.9192,32.8430 39.9182)))', 4326)
  ),
  (
    4,
    'ANK-004',
    NULL,
    0,
    14,
    'Zeynep Arslan',
    'Tarim',
    32200.00,
    'Golbasi',
    'Ankara',
    ST_Multi(ST_GeomFromText('POLYGON((32.8392 39.9162,32.8416 39.9161,32.8420 39.9169,32.8412 39.9178,32.8397 39.9175,32.8392 39.9162))', 4326))
  ),
  (
    5,
    'ANK-001-A',
    1,
    1,
    17,
    'Ali Temurtas',
    'Konut',
    5400.00,
    'Cankaya',
    'Ankara',
    ST_Multi(ST_GeomFromText('POLYGON((32.8421 39.9201,32.8430 39.9201,32.8430 39.9208,32.8421 39.9208,32.8421 39.9201))', 4326))
  ),
  (
    6,
    'ANK-001-B',
    1,
    1,
    17,
    'Ali Temurtas',
    'Konut',
    6300.00,
    'Cankaya',
    'Ankara',
    ST_Multi(ST_GeomFromText('POLYGON((32.8431 39.9201,32.8441 39.9201,32.8441 39.9209,32.8436 39.9211,32.8431 39.9208,32.8431 39.9201))', 4326))
  ),
  (
    7,
    'ANK-001-A-1',
    5,
    2,
    19,
    'Ali Temurtas',
    'Konut',
    2100.00,
    'Cankaya',
    'Ankara',
    ST_Multi(ST_GeomFromText('POLYGON((32.8422 39.9202,32.8426 39.9202,32.8426 39.92055,32.8422 39.92055,32.8422 39.9202))', 4326))
  ),
  (
    8,
    'ANK-001-A-2',
    5,
    2,
    19,
    'Ali Temurtas',
    'Konut',
    2400.00,
    'Cankaya',
    'Ankara',
    ST_Multi(ST_GeomFromText('POLYGON((32.84262 39.9202,32.84295 39.92026,32.8429 39.92072,32.84258 39.92067,32.84262 39.9202))', 4326))
  );

SELECT setval('cbs.parcels_id_seq', (SELECT MAX(id) FROM cbs.parcels));

CREATE INDEX parcels_geom_gix ON cbs.parcels USING GIST (geom);
CREATE INDEX parcels_parcel_no_idx ON cbs.parcels (parcel_no);
CREATE INDEX parcels_parent_id_idx ON cbs.parcels (parent_id);
CREATE INDEX parcels_min_zoom_idx ON cbs.parcels (min_zoom);
