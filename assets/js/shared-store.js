export const API_URL = '/api';

export const socket = typeof io !== 'undefined' ? io() : null;

// =======================
// PENYIMPANAN DATA COMPLAINTS
// =======================
let _complaints = [];

export function readComplaints() {
  return _complaints;
}

export function setComplaints(data) {
  _complaints = data;
}

// =======================
// AUTENTIKASI (JWT)
// =======================
export function getAuthToken() {
  return sessionStorage.getItem('adminToken');
}

export function setAuthToken(token) {
  sessionStorage.setItem('adminToken', token);
}

export function clearAuthToken() {
  sessionStorage.removeItem('adminToken');
}

// =======================
// API ADMIN
// =======================
export async function loadComplaints() {
  try {
    const token = getAuthToken();
    if (!token) throw new Error("Sesi admin tidak valid atau belum login.");

    const res = await fetch(`${API_URL}/admin/complaints`, {
      headers: { 'Authorization': `Bearer ${token}` }
    });
    
    if (!res.ok) {
      if(res.status === 403 || res.status === 401) {
        clearAuthToken();
      }
      throw new Error('Akses Ditolak');
    }
    const data = await res.json();
    setComplaints(data);
    return data;
  } catch (err) {
    throw err;
  }
}

export async function updateComplaintAPI(ticketNumber, patch) {
  try {
    const token = getAuthToken();
    if (!token) throw new Error("Akses Ditolak");

    const res = await fetch(`${API_URL}/admin/complaints/${ticketNumber}`, {
      method: 'PATCH',
      headers: { 
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${token}`
      },
      body: JSON.stringify(patch)
    });
    const result = await res.json();
    if (result.success) return result;
    return null;
  } catch (err) {
    throw err;
  }
}

export async function adminLoginAPI(password) {
  try {
    const res = await fetch(`${API_URL}/admin/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password })
    });
    const data = await res.json();
    if (data.success && data.token) {
      setAuthToken(data.token);
    }
    return data;
  } catch (err) {
    return { success: false, message: "Koneksi ke server gagal" };
  }
}

// =======================
// API PELAPOR (PUBLIK)
// =======================
export async function trackComplaintAPI(query) {
  try {
    const res = await fetch(`${API_URL}/complaints/track/${query}`);
    if (!res.ok) throw new Error("Pengaduan tidak ditemukan");
    return await res.json();
  } catch (err) {
    throw err;
  }
}

export async function createComplaintAPI(data) {
  try {
    const res = await fetch(`${API_URL}/complaints`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data)
    });
    if (!res.ok) throw new Error('Server error saat mengirim form');
    return await res.json();
  } catch (err) {
    throw err;
  }
}

// =======================
// WEBSOCKET & UTILS
// =======================
export function subscribe(handler) {
  if (socket) {
    socket.on('new-complaint', (data) => handler({ type: 'new-complaint', payload: data }));
    socket.on('status-updated', (data) => handler({ type: 'status-updated', payload: data }));
  }
  return () => {
    if (socket) {
      socket.off('new-complaint');
      socket.off('status-updated');
    }
  };
}

export function getStats(list) {
  return {
    total: list.length,
    pending: list.filter((x) => x.status === "Baru").length,
    processing: list.filter((x) => x.status === "Diproses").length,
    done: list.filter((x) => x.status === "Selesai" || x.status === "Ditolak").length
  };
}
