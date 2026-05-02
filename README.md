# GIS Parsel Demo

A small GIS project built with PostGIS, GeoServer, WFS, Node.js, and React/OpenLayers.

Application flow:

1. The `cbs.parcels` table is created in PostGIS.
2. GeoServer publishes this table as the `cbs:parcels` layer.
3. React/OpenLayers draws parcels from WFS on top of an OpenStreetMap base map.
4. As the zoom level increases, child parcels with a matching `min_zoom` value become visible.
5. When a parcel is selected on the map, the Node.js backend fetches its details from PostGIS.
6. The user can draw on the map to add a new parcel.

## Running

```bash
docker compose up --build
```

Services:

- Frontend: http://localhost:5173
- Backend health: http://localhost:3001/api/health
- Backend WFS proxy: http://localhost:3001/ws/wfs
- GeoServer: http://localhost:8080/geoserver
- GeoServer user: `admin`
- GeoServer password: `geoserver`
- PostGIS: `localhost:15432`, db/user/password: `cbs`

## Data Model

Parcels are stored in PostGIS as `geometry(MultiPolygon, 4326)`.

```sql
geom geometry(MultiPolygon, 4326) NOT NULL
```

The parcel table includes additional columns for hierarchy and zoom-controlled visibility:

- `parent_id`: The parent parcel that a child parcel belongs to.
- `level`: The hierarchy level of the parcel.
- `min_zoom`: The minimum zoom level at which the parcel starts to appear on the map.

`MultiPolygon` supports both single-piece parcels and parcels made up of multiple separate pieces. The demo data includes parent parcels, child parcels, deeper nested child parcels, trapezoid parcels, L-shaped parcels, and two-piece parcel examples.

## Projection Logic

Data is stored and published as `EPSG:4326` in PostGIS and GeoServer WFS. This format uses latitude/longitude coordinates.

The OpenStreetMap base map is displayed in OpenLayers using `EPSG:3857`, also known as Web Mercator. For that reason, the frontend explicitly transforms coordinates when reading GeoJSON from WFS:

```js
new GeoJSON({
  dataProjection: 'EPSG:4326',
  featureProjection: 'EPSG:3857',
})
```

This keeps the database coordinate system unchanged; only the feature coordinates drawn on the screen are converted to the map projection.

## Revealing Child Parcels by Zoom

The frontend sends the active zoom level as a CQL filter in the WFS request:

```text
cql_filter=min_zoom <= 17
```

As the user zooms in on the map, more detailed child parcels are loaded from WFS.

## WFS URL and Standard Parameters

Once the GeoServer layer is running, the WFS GeoJSON request is:

```text
http://localhost:8080/geoserver/cbs/ows?service=WFS&version=1.0.0&request=GetFeature&typeName=cbs:parcels&outputFormat=application/json
```

By default, the frontend reads the same WFS through the backend proxy. This endpoint reduces browser CORS issues and forwards commonly used WFS parameters in GIS projects:

```text
http://localhost:3001/ws/wfs?typeName=cbs:parcels
```

Important supported query parameters:

- `typeName`: GeoServer layer name. Example: `cbs:parcels`
- `request`: WFS request. Example: `GetFeature`
- `outputFormat`: Example: `application/json`
- `srsName`: Coordinate system. Example: `EPSG:4326`
- `bbox`: Bounding box for fetching records within the current map view.
- `cql_filter`: GeoServer CQL filter.
- `propertyName`: Limits the returned columns.
- `maxFeatures` / `count`: Limits the number of returned records.

Short endpoint for parcels:

```text
http://localhost:3001/ws/layers/parcels/features
```

## CQL Filter Examples

Residential parcels:

```text
http://localhost:3001/ws/wfs?typeName=cbs:parcels&cql_filter=land_use='Konut'
```

Search by parcel number:

```text
http://localhost:3001/ws/wfs?typeName=cbs:parcels&cql_filter=parcel_no='ANK-001'
```

District filter:

```text
http://localhost:3001/ws/wfs?typeName=cbs:parcels&cql_filter=district='Cankaya'
```

Return specific columns:

```text
http://localhost:3001/ws/wfs?typeName=cbs:parcels&propertyName=id,parcel_no,land_use,geom
```

Fetch parcels by zoom level:

```text
http://localhost:3001/ws/wfs?typeName=cbs:parcels&cql_filter=min_zoom <= 17
```

## Adding Parcels by Drawing

When a parcel is selected in the frontend, geometry drawn with `Parsel Ciz` is saved as a child parcel of the selected parcel. If no parcel is selected, the new record becomes a top-level parcel.

Create endpoint:

```http
POST /api/parcels
Content-Type: application/json
```

Example body:

```json
{
  "parcelNo": "ANK-001-C",
  "parentId": 1,
  "level": 1,
  "minZoom": 17,
  "ownerName": "Yeni Malik",
  "landUse": "Konut",
  "district": "Cankaya",
  "city": "Ankara",
  "geometry": {
    "type": "Polygon",
    "coordinates": [
      [
        [32.8421, 39.9201],
        [32.8425, 39.9201],
        [32.8425, 39.9205],
        [32.8421, 39.9205],
        [32.8421, 39.9201]
      ]
    ]
  }
}
```

The backend treats incoming GeoJSON as `EPSG:4326`, saves it as a `MultiPolygon` with `ST_Multi(...)`, and calculates area information with PostGIS.

## Folders

- `db/init/01_parcels.sql`: PostGIS extension, schema, parcel table, and demo data.
- `geoserver/init/publish-layer.sh`: Publishes the workspace, datastore, and layer through the GeoServer REST API.
- `backend/src/index.js`: Express API, PostGIS queries, `/ws/wfs`, and layer-based WFS proxy.
- `frontend/src/App.jsx`: OpenLayers map, WFS vector layer, zoom-based parcel reveal, parcel selection, and drawing mode.

## How It Works

PostGIS stores geometry as `geometry(MultiPolygon, 4326)`. GeoServer reads this table through the PostGIS datastore and publishes it as a WFS service. OpenLayers sends the `cql_filter=min_zoom <= zoom` filter to WFS based on the active zoom level. When the user clicks a polygon, the `id` inside the feature is read and the backend `/api/parcels/:id` endpoint is called. The backend reads the same record from PostGIS and returns owner, land use, city/district, and area information. Newly drawn parcels are saved to PostGIS through the `/api/parcels` endpoint.

## Clean Start

If you want to recreate the database or GeoServer settings from scratch:

```bash
docker compose down -v
docker compose up --build
```
