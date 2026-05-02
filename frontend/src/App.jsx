import React, { useEffect, useRef, useState } from 'react';
import GeoJSON from 'ol/format/GeoJSON.js';
import Map from 'ol/Map.js';
import View from 'ol/View.js';
import { Fill, Stroke, Style, Text } from 'ol/style.js';
import { OSM, Vector as VectorSource } from 'ol/source.js';
import { Draw, Select } from 'ol/interaction.js';
import { Tile as TileLayer, Vector as VectorLayer } from 'ol/layer.js';
import { click } from 'ol/events/condition.js';
import { fromLonLat } from 'ol/proj.js';

const apiUrl = import.meta.env.VITE_API_URL || 'http://localhost:3001';
const wfsUrl = import.meta.env.VITE_WFS_URL || 'http://localhost:3001/ws/wfs';
const parcelLayerName = 'cbs:parcels';
const geoJsonFormat = new GeoJSON({
  dataProjection: 'EPSG:4326',
  featureProjection: 'EPSG:3857',
});

const parcelStyle = (feature) => {
  const level = Number(feature.get('level') || 0);
  const colors = [
    ['rgba(21, 115, 71, 0.22)', '#157347'],
    ['rgba(30, 100, 190, 0.24)', '#1e64be'],
    ['rgba(219, 126, 38, 0.28)', '#db7e26'],
  ];
  const [fillColor, strokeColor] = colors[Math.min(level, colors.length - 1)];

  return new Style({
    fill: new Fill({ color: fillColor }),
    stroke: new Stroke({ color: strokeColor, width: level === 0 ? 2 : 2.5 }),
    text: new Text({
      text: feature.get('parcel_no') || '',
      fill: new Fill({ color: '#16201c' }),
      stroke: new Stroke({ color: '#ffffff', width: 3 }),
      font: '600 13px Inter, system-ui, sans-serif',
      overflow: true,
    }),
  });
};

const selectedStyle = new Style({
  fill: new Fill({ color: 'rgba(220, 76, 54, 0.34)' }),
  stroke: new Stroke({ color: '#dc4c36', width: 3 }),
});

function getWfsRequestUrl(zoom) {
  const params = new URLSearchParams({
    service: 'WFS',
    version: '1.0.0',
    request: 'GetFeature',
    typeName: parcelLayerName,
    outputFormat: 'application/json',
    srsName: 'EPSG:4326',
    cql_filter: `min_zoom <= ${zoom}`,
  });

  return `${wfsUrl}?${params.toString()}`;
}

function parcelToFeature(parcel) {
  const feature = geoJsonFormat.readFeature({
    type: 'Feature',
    id: `parcels.${parcel.id}`,
    geometry: parcel.geometry,
    properties: {
      id: parcel.id,
      parcel_no: parcel.parcelNo,
      parent_id: parcel.parentId,
      level: parcel.level,
      min_zoom: parcel.minZoom,
      owner_name: parcel.ownerName,
      land_use: parcel.landUse,
      area_m2: parcel.areaM2,
      district: parcel.district,
      city: parcel.city,
    },
  });

  feature.setId(`parcels.${parcel.id}`);
  return feature;
}

export default function App() {
  const mapElement = useRef(null);
  const mapRef = useRef(null);
  const vectorSourceRef = useRef(null);
  const drawInteractionRef = useRef(null);
  const pendingFeatureRef = useRef(null);
  const zoomRef = useRef(16);
  const formRef = useRef(null);
  const selectedParcelRef = useRef(null);
  const [selectedParcel, setSelectedParcel] = useState(null);
  const [zoomLevel, setZoomLevel] = useState(16);
  const [drawEnabled, setDrawEnabled] = useState(false);
  const [hasPendingParcel, setHasPendingParcel] = useState(false);
  const [status, setStatus] = useState('Parseller yukleniyor...');
  const [form, setForm] = useState({
    parcelNo: '',
    ownerName: 'Yeni Malik',
    landUse: 'Konut',
    district: 'Cankaya',
    city: 'Ankara',
    minZoom: 16,
  });

  formRef.current = form;
  selectedParcelRef.current = selectedParcel;

  useEffect(() => {
    const vectorSource = new VectorSource({
      format: geoJsonFormat,
      url: getWfsRequestUrl(zoomRef.current),
    });
    vectorSourceRef.current = vectorSource;

    vectorSource.on('featuresloadend', () => {
      setStatus(`Zoom ${zoomRef.current}: gorunur parseller yuklendi.`);
    });
    vectorSource.on('featuresloaderror', () => setStatus('WFS verisi alinamadi. GeoServer durumunu kontrol et.'));

    const vectorLayer = new VectorLayer({
      source: vectorSource,
      style: parcelStyle,
    });

    const map = new Map({
      target: mapElement.current,
      layers: [
        new TileLayer({
          source: new OSM(),
        }),
        vectorLayer,
      ],
      view: new View({
        center: fromLonLat([32.85, 39.92]),
        zoom: 16,
      }),
    });

    const select = new Select({
      condition: click,
      layers: [vectorLayer],
      style: selectedStyle,
    });

    select.on('select', async (event) => {
      const feature = event.selected[0];

      if (!feature) {
        setSelectedParcel(null);
        return;
      }

      const id = feature.get('id') ?? String(feature.getId()).split('.').pop();
      setStatus('Parsel detayi aliniyor...');

      try {
        const response = await fetch(`${apiUrl}/api/parcels/${id}`);
        if (!response.ok) throw new Error('Parsel detayi alinamadi.');
        const parcel = await response.json();
        setSelectedParcel(parcel);
        setForm((current) => ({
          ...current,
          minZoom: Math.max(Number(parcel.minZoom || zoomRef.current) + 1, zoomRef.current),
        }));
        setStatus('Parsel secildi.');
      } catch (error) {
        console.error(error);
        setStatus('Backend parsel detayini donduremedi.');
      }
    });

    map.addInteraction(select);
    mapRef.current = map;

    map.on('moveend', () => {
      const nextZoom = Math.floor(map.getView().getZoom() || 0);

      if (nextZoom === zoomRef.current) return;

      zoomRef.current = nextZoom;
      setZoomLevel(nextZoom);
      vectorSource.setUrl(getWfsRequestUrl(nextZoom));
      vectorSource.refresh();
    });

    return () => {
      map.setTarget(undefined);
      mapRef.current = null;
      vectorSourceRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    const vectorSource = vectorSourceRef.current;

    if (!map || !vectorSource) return undefined;

    if (drawInteractionRef.current) {
      map.removeInteraction(drawInteractionRef.current);
      drawInteractionRef.current = null;
    }

    if (!drawEnabled) return undefined;

    const draw = new Draw({
      source: vectorSource,
      type: 'Polygon',
    });

    draw.on('drawend', async (event) => {
      pendingFeatureRef.current = event.feature;
      setHasPendingParcel(true);
      setDrawEnabled(false);
      setStatus('Cizim tamamlandi. Parseli kaydetmek icin Kaydet butonuna bas.');
    });

    map.addInteraction(draw);
    drawInteractionRef.current = draw;

    return () => {
      map.removeInteraction(draw);
      drawInteractionRef.current = null;
    };
  }, [drawEnabled]);

  function updateForm(key, value) {
    setForm((current) => ({
      ...current,
      [key]: value,
    }));
  }

  function clearPendingParcel() {
    const vectorSource = vectorSourceRef.current;

    if (pendingFeatureRef.current && vectorSource) {
      vectorSource.removeFeature(pendingFeatureRef.current);
    }

    pendingFeatureRef.current = null;
    setHasPendingParcel(false);
    setStatus('Cizim iptal edildi.');
  }

  async function savePendingParcel() {
    const vectorSource = vectorSourceRef.current;
    const pendingFeature = pendingFeatureRef.current;

    if (!pendingFeature || !vectorSource) {
      setStatus('Kaydedilecek cizim yok.');
      return;
    }

    const currentForm = formRef.current;
    const parent = selectedParcelRef.current;
    const geometry = geoJsonFormat.writeGeometryObject(pendingFeature.getGeometry());

    setStatus('Cizilen parsel kaydediliyor...');

    try {
      const response = await fetch(`${apiUrl}/api/parcels`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          parcelNo: currentForm.parcelNo,
          parentId: parent?.id ?? null,
          level: parent ? Number(parent.level || 0) + 1 : 0,
          minZoom: Number(currentForm.minZoom || zoomRef.current),
          ownerName: currentForm.ownerName,
          landUse: currentForm.landUse,
          district: currentForm.district,
          city: currentForm.city,
          geometry,
        }),
      });

      if (!response.ok) {
        const errorBody = await response.json().catch(() => ({}));
        throw new Error(errorBody.message || 'Parsel kaydedilemedi.');
      }

      const parcel = await response.json();
      const visibleZoom = Math.max(zoomRef.current, Number(parcel.minZoom || zoomRef.current));
      const map = mapRef.current;

      vectorSource.removeFeature(pendingFeature);
      vectorSource.addFeature(parcelToFeature(parcel));
      pendingFeatureRef.current = null;
      setHasPendingParcel(false);
      setSelectedParcel(parcel);
      setForm((current) => ({ ...current, parcelNo: '' }));
      zoomRef.current = visibleZoom;
      setZoomLevel(visibleZoom);
      vectorSource.setUrl(getWfsRequestUrl(visibleZoom));
      if (map && Math.floor(map.getView().getZoom() || 0) < visibleZoom) {
        map.getView().animate({ zoom: visibleZoom, duration: 250 });
      }
      setStatus('Yeni parsel kaydedildi.');
    } catch (error) {
      console.error(error);
      setStatus(error.message);
    }
  }

  return (
    <main className="app-shell">
      <section className="map-wrap">
        <div ref={mapElement} className="map" />
      </section>

      <aside className="side-panel">
        <div>
          <p className="eyebrow">PostGIS + GeoServer + WFS</p>
          <h1>Turkiye Parsel Secimi</h1>
          <p className="status">{status}</p>
        </div>

        <section className="tool-panel">
          <div className="tool-row">
            <span>Zoom</span>
            <strong>{zoomLevel}</strong>
          </div>
          <div className="tool-row">
            <span>Ust Parsel</span>
            <strong>{selectedParcel?.parcelNo || '-'}</strong>
          </div>
          <button
            className={drawEnabled ? 'primary-button active' : 'primary-button'}
            type="button"
            onClick={() => setDrawEnabled((enabled) => !enabled)}
          >
            {drawEnabled ? 'Cizimi Iptal Et' : 'Parsel Ciz'}
          </button>
          {hasPendingParcel ? (
            <div className="action-grid">
              <button className="primary-button" type="button" onClick={savePendingParcel}>
                Kaydet
              </button>
              <button className="secondary-button" type="button" onClick={clearPendingParcel}>
                Temizle
              </button>
            </div>
          ) : null}
        </section>

        <section className="form-panel">
          <label>
            Parsel No
            <input
              value={form.parcelNo}
              onChange={(event) => updateForm('parcelNo', event.target.value)}
              placeholder="Bos kalirsa otomatik"
            />
          </label>
          <label>
            Malik
            <input value={form.ownerName} onChange={(event) => updateForm('ownerName', event.target.value)} />
          </label>
          <label>
            Kullanim
            <select value={form.landUse} onChange={(event) => updateForm('landUse', event.target.value)}>
              <option value="Konut">Konut</option>
              <option value="Ticaret">Ticaret</option>
              <option value="Park">Park</option>
              <option value="Tarim">Tarim</option>
              <option value="Sanayi">Sanayi</option>
            </select>
          </label>
          <label>
            Min Zoom
            <input
              min="14"
              max="22"
              type="number"
              value={form.minZoom}
              onChange={(event) => updateForm('minZoom', event.target.value)}
            />
          </label>
        </section>

        {selectedParcel ? (
          <dl className="parcel-details">
            <div>
              <dt>Parsel No</dt>
              <dd>{selectedParcel.parcelNo}</dd>
            </div>
            <div>
              <dt>Malik</dt>
              <dd>{selectedParcel.ownerName}</dd>
            </div>
            <div>
              <dt>Kullanim</dt>
              <dd>{selectedParcel.landUse}</dd>
            </div>
            <div>
              <dt>Seviye / Min Zoom</dt>
              <dd>
                {selectedParcel.level} / {selectedParcel.minZoom}
              </dd>
            </div>
            <div>
              <dt>Il / Ilce</dt>
              <dd>
                {selectedParcel.city} / {selectedParcel.district}
              </dd>
            </div>
            <div>
              <dt>Kayitli Alan</dt>
              <dd>{Number(selectedParcel.areaM2).toLocaleString('tr-TR')} m2</dd>
            </div>
            <div>
              <dt>PostGIS Hesap</dt>
              <dd>{Number(selectedParcel.calculatedAreaM2).toLocaleString('tr-TR')} m2</dd>
            </div>
          </dl>
        ) : (
          <div className="empty-state">
            <strong>Secili parsel yok</strong>
            <span>Haritadaki yesil poligonlardan birini sec.</span>
          </div>
        )}
      </aside>
    </main>
  );
}
