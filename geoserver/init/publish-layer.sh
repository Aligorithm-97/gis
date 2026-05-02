set -eu

GEOSERVER_URL="http://geoserver:8080/geoserver"
AUTH="admin:geoserver"
WORKSPACE="cbs"
STORE="postgis"

echo "Waiting for GeoServer REST API..."
until curl -fsS -u "$AUTH" "$GEOSERVER_URL/rest/about/version.xml" >/dev/null; do
  sleep 5
done

echo "Creating workspace if needed..."
curl -fsS -u "$AUTH" -H "Content-Type: application/json" \
  -X POST "$GEOSERVER_URL/rest/workspaces" \
  -d "{\"workspace\":{\"name\":\"$WORKSPACE\"}}" || true

echo "Creating PostGIS datastore if needed..."
curl -fsS -u "$AUTH" -H "Content-Type: application/json" \
  -X POST "$GEOSERVER_URL/rest/workspaces/$WORKSPACE/datastores" \
  -d "{
    \"dataStore\": {
      \"name\": \"$STORE\",
      \"connectionParameters\": {
        \"entry\": [
          {\"@key\":\"host\", \"$\":\"postgis\"},
          {\"@key\":\"port\", \"$\":\"5432\"},
          {\"@key\":\"database\", \"$\":\"cbs\"},
          {\"@key\":\"schema\", \"$\":\"cbs\"},
          {\"@key\":\"user\", \"$\":\"cbs\"},
          {\"@key\":\"passwd\", \"$\":\"cbs\"},
          {\"@key\":\"dbtype\", \"$\":\"postgis\"},
          {\"@key\":\"Expose primary keys\", \"$\":\"true\"}
        ]
      }
    }
  }" || true

echo "Publishing parcels feature type..."
curl -fsS -u "$AUTH" -H "Content-Type: application/json" \
  -X POST "$GEOSERVER_URL/rest/workspaces/$WORKSPACE/datastores/$STORE/featuretypes" \
  -d '{
    "featureType": {
      "name": "parcels",
      "nativeName": "parcels",
      "title": "Demo Parseller",
      "srs": "EPSG:4326",
      "enabled": true
    }
  }' || true

echo "GeoServer layer is ready: cbs:parcels"

