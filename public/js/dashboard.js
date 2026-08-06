let currentUser = null;
let map = null;
let markers = [];

async function loadMe() {
  const res = await fetch('/api/me');
  if (!res.ok) {
    window.location.href = '/index.html';
    return;
  }
  const data = await res.json();
  currentUser = data.user;
  renderUser();
}

function renderUser() {
  document.getElementById('userName').textContent = currentUser.name;

  const link = `${window.location.origin}/emergency.html?token=${currentUser.emergencyToken}`;
  document.getElementById('emergencyLink').textContent = link;

  document.getElementById('bloodType').value = currentUser.medical.bloodType || '';
  document.getElementById('allergies').value = currentUser.medical.allergies || '';
  document.getElementById('conditions').value = currentUser.medical.conditions || '';
  document.getElementById('medications').value = currentUser.medical.medications || '';
  document.getElementById('notes').value = currentUser.medical.notes || '';

  renderContacts();
}

function renderContacts() {
  const list = document.getElementById('contactsList');
  list.innerHTML = '';
  const contacts = currentUser.contacts.length ? currentUser.contacts : [{ name: '', relation: '', phone: '' }];
  contacts.forEach((c, i) => addContactRow(c, i));
}

function addContactRow(c = { name: '', relation: '', phone: '' }) {
  const list = document.getElementById('contactsList');
  const row = document.createElement('div');
  row.className = 'contact-row';
  row.innerHTML = `
    <input placeholder="Name" class="c-name" value="${escapeHtml(c.name)}" />
    <input placeholder="Relation" class="c-relation" value="${escapeHtml(c.relation)}" />
    <input placeholder="Phone" class="c-phone" value="${escapeHtml(c.phone)}" />
    <button title="Remove">✕</button>
  `;
  row.querySelector('button').onclick = () => row.remove();
  list.appendChild(row);
}

function escapeHtml(str) {
  const div = document.createElement('div');
  div.textContent = str || '';
  return div.innerHTML;
}

document.getElementById('addContactBtn').onclick = () => addContactRow();

document.getElementById('logoutBtn').onclick = async () => {
  await fetch('/api/logout', { method: 'POST' });
  window.location.href = '/index.html';
};

document.getElementById('copyLinkBtn').onclick = async () => {
  const link = document.getElementById('emergencyLink').textContent;
  await navigator.clipboard.writeText(link);
  alert('Link copied to clipboard.');
};

document.getElementById('openLinkBtn').onclick = () => {
  const link = document.getElementById('emergencyLink').textContent;
  window.open(link, '_blank');
};

document.getElementById('regenBtn').onclick = async () => {
  if (!confirm('This will invalidate your old emergency link. Anyone using the old link will no longer be able to view your info. Continue?')) return;
  const res = await fetch('/api/profile/regenerate-link', { method: 'POST' });
  const data = await res.json();
  currentUser = data.user;
  renderUser();
};

document.getElementById('saveBtn').onclick = async () => {
  const successEl = document.getElementById('saveSuccess');
  const errorEl = document.getElementById('saveError');
  successEl.classList.remove('show');
  errorEl.classList.remove('show');

  const contactRows = Array.from(document.querySelectorAll('.contact-row'));
  const contacts = contactRows.map((row) => ({
    name: row.querySelector('.c-name').value.trim(),
    relation: row.querySelector('.c-relation').value.trim(),
    phone: row.querySelector('.c-phone').value.trim(),
  }));

  const medical = {
    bloodType: document.getElementById('bloodType').value,
    allergies: document.getElementById('allergies').value,
    conditions: document.getElementById('conditions').value,
    medications: document.getElementById('medications').value,
    notes: document.getElementById('notes').value,
  };

  try {
    const res = await fetch('/api/profile', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ contacts, medical }),
    });
    const data = await res.json();
    if (!res.ok) {
      errorEl.textContent = data.error || 'Could not save.';
      errorEl.classList.add('show');
      return;
    }
    currentUser = data.user;
    renderUser();
    successEl.classList.add('show');
    setTimeout(() => successEl.classList.remove('show'), 2500);
  } catch (e) {
    errorEl.textContent = 'Network error while saving.';
    errorEl.classList.add('show');
  }
};

// ---------- Nearby hospitals ----------
function distanceKm(lat1, lon1, lat2, lon2) {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) * Math.cos((lat2 * Math.PI) / 180) * Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

document.getElementById('findHospitalsBtn').onclick = () => {
  const statusEl = document.getElementById('hospitalStatus');
  const listEl = document.getElementById('hospitalList');
  listEl.innerHTML = '';
  statusEl.textContent = 'Getting your location...';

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
        renderHospitals(latitude, longitude, hospitals);
        statusEl.textContent = hospitals.length
          ? `Found ${hospitals.length} hospital(s) nearby.`
          : 'No hospitals found within 10km. Try again or widen your search area.';
      } catch (e) {
        statusEl.textContent = 'Could not fetch hospitals. Please check your connection and try again.';
      }
    },
    () => {
      statusEl.textContent = 'Location access denied. Please enable location to find nearby hospitals.';
    },
    { enableHighAccuracy: true, timeout: 10000 }
  );
};

async function fetchNearbyHospitals(lat, lon) {
  // Overpass API (OpenStreetMap) — free, no API key required.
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

function renderHospitals(userLat, userLon, hospitals) {
  const mapEl = document.getElementById('map');
  mapEl.style.display = 'block';

  if (!map) {
    map = L.map('map').setView([userLat, userLon], 13);
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
    }).addTo(map);
  } else {
    map.setView([userLat, userLon], 13);
  }

  markers.forEach((m) => map.removeLayer(m));
  markers = [];

  const youMarker = L.marker([userLat, userLon], { title: 'You' }).addTo(map);
  youMarker.bindPopup('You are here').openPopup();
  markers.push(youMarker);

  const listEl = document.getElementById('hospitalList');
  listEl.innerHTML = '';

  hospitals.forEach((h) => {
    const marker = L.marker([h.lat, h.lon]).addTo(map);
    marker.bindPopup(`<b>${escapeHtml(h.name)}</b><br/>${h.dist.toFixed(2)} km away`);
    markers.push(marker);

    const item = document.createElement('div');
    item.className = 'hospital-item';
    const directionsUrl = `https://www.openstreetmap.org/directions?from=${userLat}%2C${userLon}&to=${h.lat}%2C${h.lon}`;
    item.innerHTML = `
      <div>
        <div class="hname">${escapeHtml(h.name)}</div>
        <div class="hdist">${h.dist.toFixed(2)} km away</div>
      </div>
      <a href="${directionsUrl}" target="_blank" rel="noopener">Directions →</a>
    `;
    listEl.appendChild(item);
  });
}

loadMe();
