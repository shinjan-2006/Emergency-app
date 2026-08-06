function escapeHtml(str) {
  const div = document.createElement('div');
  div.textContent = str || '';
  return div.innerHTML;
}

function fieldRow(label, value) {
  if (!value) return '';
  return `
    <div class="field-view">
      <div class="k">${escapeHtml(label)}</div>
      <div class="v">${escapeHtml(value)}</div>
    </div>
  `;
}

async function load() {
  const params = new URLSearchParams(window.location.search);
  const token = params.get('token');
  const loadingEl = document.getElementById('loading');
  const contentEl = document.getElementById('content');
  const notFoundEl = document.getElementById('notFound');

  if (!token) {
    loadingEl.style.display = 'none';
    notFoundEl.style.display = 'block';
    return;
  }

  try {
    const res = await fetch(`/api/emergency/${encodeURIComponent(token)}`);
    if (!res.ok) {
      loadingEl.style.display = 'none';
      notFoundEl.style.display = 'block';
      return;
    }
    const data = await res.json();

    document.getElementById('pName').textContent = data.name || 'Emergency Info';

    const contactsView = document.getElementById('contactsView');
    if (data.contacts && data.contacts.length) {
      contactsView.innerHTML = data.contacts
        .map(
          (c) => `
        <div class="field-view">
          <div class="k">${escapeHtml(c.relation || 'Contact')}</div>
          <div class="v">${escapeHtml(c.name)} — <a class="tel" href="tel:${escapeHtml(c.phone)}">${escapeHtml(c.phone)}</a></div>
        </div>
      `
        )
        .join('');
    } else {
      contactsView.innerHTML = '<p class="muted">No emergency contacts listed.</p>';
    }

    const medicalView = document.getElementById('medicalView');
    const m = data.medical || {};
    const rows =
      fieldRow('Blood type', m.bloodType) +
      fieldRow('Allergies', m.allergies) +
      fieldRow('Chronic conditions', m.conditions) +
      fieldRow('Current medications', m.medications) +
      fieldRow('Notes for responders', m.notes);
    medicalView.innerHTML = rows || '<p class="muted">No medical information listed.</p>';

    loadingEl.style.display = 'none';
    contentEl.style.display = 'block';
  } catch (e) {
    loadingEl.style.display = 'none';
    notFoundEl.style.display = 'block';
  }
}

function distanceKm(lat1, lon1, lat2, lon2) {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) * Math.cos((lat2 * Math.PI) / 180) * Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

async function fetchNearbyHospitals(lat, lon) {
  const radiusMeters = 10000;
  const query = `
    [out:json][timeout:25];
    (
      node["amenity"="hospital"](around:${radiusMeters},${lat},${lon});
      way["amenity"="hospital"](around:${radiusMeters},${lat},${lon});
    );
    out center;
  `;
  const res = await fetch('https://overpass-api.de/api/interpreter', {
    method: 'POST',
    body: query,
  });
  if (!res.ok) throw new Error('Overpass request failed');
  const data = await res.json();
  return data.elements
    .map((el) => {
      const elLat = el.lat || (el.center && el.center.lat);
      const elLon = el.lon || (el.center && el.center.lon);
      if (!elLat || !elLon) return null;
      return {
        name: (el.tags && el.tags.name) || 'Unnamed Hospital',
        lat: elLat,
        lon: elLon,
        dist: distanceKm(lat, lon, elLat, elLon),
      };
    })
    .filter(Boolean)
    .sort((a, b) => a.dist - b.dist)
    .slice(0, 10);
}

document.getElementById('findHospitalsBtn')?.addEventListener('click', () => {
  const statusEl = document.getElementById('hospitalStatus');
  const listEl = document.getElementById('hospitalList');
  listEl.innerHTML = '';
  statusEl.textContent = 'Getting location...';

  if (!navigator.geolocation) {
    statusEl.textContent = 'Geolocation is not supported by this browser.';
    return;
  }

  navigator.geolocation.getCurrentPosition(
    async (pos) => {
      const { latitude, longitude } = pos.coords;
      statusEl.textContent = 'Searching nearby hospitals...';
      try {
        const hospitals = await fetchNearbyHospitals(latitude, longitude);
        statusEl.textContent = hospitals.length ? `Found ${hospitals.length} hospital(s) nearby.` : 'No hospitals found nearby.';
        listEl.innerHTML = hospitals
          .map((h) => {
            const directionsUrl = `https://www.openstreetmap.org/directions?from=${latitude}%2C${longitude}&to=${h.lat}%2C${h.lon}`;
            return `
            <div class="hospital-item">
              <div>
                <div class="hname">${escapeHtml(h.name)}</div>
                <div class="hdist">${h.dist.toFixed(2)} km away</div>
              </div>
              <a href="${directionsUrl}" target="_blank" rel="noopener">Directions →</a>
            </div>
          `;
          })
          .join('');
      } catch (e) {
        statusEl.textContent = 'Could not fetch hospitals. Check connection and try again.';
      }
    },
    () => {
      statusEl.textContent = 'Location access denied.';
    },
    { enableHighAccuracy: true, timeout: 10000 }
  );
});

load();
