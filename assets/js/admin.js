import { getStats, readComplaints, subscribe, updateComplaintAPI, adminLoginAPI, loadComplaints } from "./shared-store.js";

document.addEventListener('DOMContentLoaded', async () => {
  // Coba load data jika sudah login, abaikan error jika belum login
  try {
    await loadComplaints();
  } catch (_e) {
    // Belum login - tidak perlu ditampilkan
  }
});
const rows = document.getElementById("adminRows");
const statsPanel = document.getElementById("statsPanel");
const adminPanel = document.getElementById("adminPanel");
const dialog = document.getElementById("statusDialog");
const statusForm = document.getElementById("statusForm");

let isAdmin = false;
let previousCount = readComplaints().length;

const fStatus = document.getElementById("fStatus");
const fDistrict = document.getElementById("fDistrict");
const fCategory = document.getElementById("fCategory");

[fStatus, fDistrict, fCategory].forEach((el) => {
  el.addEventListener("input", renderAll);
});

document.getElementById("btnAdminLogin").addEventListener("click", async () => {
  const pass = document.getElementById("adminPassword").value;
  
  const result = await adminLoginAPI(pass);
  if (!result.success) {
    toast(result.message || "Password admin salah.", "error");
    return;
  }

  isAdmin = true;
  statsPanel.style.display = "grid";
  adminPanel.style.display = "block";
  document.getElementById("adminPassword").value = "";
  try {
    await loadComplaints();
  } catch (_e) {
    toast("Gagal memuat data pengaduan, coba refresh.", "error");
  }
  renderAll();
  toast("Admin desk aktif.", "success");
});

document.getElementById("btnAdminLogout").addEventListener("click", () => {
  isAdmin = false;
  statsPanel.style.display = "none";
  adminPanel.style.display = "none";
  toast("Admin desk dinonaktifkan.", "info");
});

statusForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  const ticket = document.getElementById("dTicket").value;
  const status = document.getElementById("dStatus").value;
  const response = document.getElementById("dResponse").value.trim();

  try {
    const updated = await updateComplaintAPI(ticket, { status, response });
    if (!updated) {
      toast("Gagal memperbarui data pengaduan.", "error");
      return;
    }

    dialog.close();
    toast(`Status ${ticket} berhasil diperbarui.`, "success");
    renderAll();
  } catch (err) {
    toast("Terjadi kesalahan koneksi server.", "error");
  }
});

subscribe((event) => {
  if (!isAdmin) return;

  const total = readComplaints().length;
  if (event.type === "new-complaint" && total > previousCount) {
    toast("Pengaduan baru masuk dan ditampilkan real-time.", "success");
  }

  previousCount = total;
  renderAll();
});

function renderAll() {
  if (!isAdmin) return;

  const all = readComplaints();
  const stats = getStats(all);

  document.getElementById("sTotal").textContent = stats.total;
  document.getElementById("sPending").textContent = stats.pending;
  document.getElementById("sProcessing").textContent = stats.processing;
  document.getElementById("sDone").textContent = stats.done;

  const filtered = all.filter((item) => {
    const okStatus = !fStatus.value || item.status === fStatus.value;
    const okDistrict = !fDistrict.value || item.district.toLowerCase().includes(fDistrict.value.toLowerCase());
    const okCategory = !fCategory.value || item.category.toLowerCase().includes(fCategory.value.toLowerCase());
    return okStatus && okDistrict && okCategory;
  });

  if (!filtered.length) {
    rows.innerHTML = '<tr><td colspan="7" class="empty-cell">Tidak ada data sesuai filter.</td></tr>';
    return;
  }

  rows.innerHTML = filtered
    .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))
    .map(
      (item) => `
      <tr>
        <td>${escapeHtml(item.ticketNumber)}</td>
        <td>${item.isAnonymous ? "Anonim" : escapeHtml(item.name)}</td>
        <td>${escapeHtml(item.category)}</td>
        <td>${statusBadge(item.status)}</td>
        <td>${escapeHtml(item.urgency)}</td>
        <td>${new Date(item.createdAt).toLocaleString("id-ID")}</td>
        <td><button class="btn btn-secondary btn-small" data-ticket="${escapeHtml(item.ticketNumber)}">Update</button></td>
      </tr>
    `
    )
    .join("");

  rows.querySelectorAll("button[data-ticket]").forEach((btn) => {
    btn.addEventListener("click", () => openUpdate(btn.dataset.ticket));
  });
}

function openUpdate(ticket) {
  const item = readComplaints().find((x) => x.ticketNumber === ticket);
  if (!item) {
    toast("Data tidak ditemukan.", "error");
    return;
  }

  let photoHtml = '';
  if (item.photoBase64) {
    photoHtml = `
      <div style="margin-top: 1rem;">
        <strong style="display: block; margin-bottom: 0.5rem;">Lampiran Foto:</strong>
        <img src="${item.photoBase64}" alt="Bukti" style="max-width: 100%; border-radius: 4px; border: 1px solid #e2e8f0;">
        ${item.photoName ? `<p style="font-size: 0.875rem; color: #64748b; margin-top: 0.25rem;">${escapeHtml(item.photoName)}</p>` : ''}
      </div>
    `;
  }

  document.getElementById("dComplaintDetail").innerHTML = `
    <div style="margin-bottom: 0.5rem;"><strong>Tiket:</strong> ${escapeHtml(item.ticketNumber)}</div>
    <div style="margin-bottom: 0.5rem;"><strong>Pelapor:</strong> ${item.isAnonymous ? "Anonim" : escapeHtml(item.name)}</div>
    <div style="margin-bottom: 0.5rem;"><strong>Kategori:</strong> ${escapeHtml(item.category)}</div>
    <div style="margin-bottom: 0.5rem;"><strong>Deskripsi:</strong><br>${escapeHtml(item.description)}</div>
    ${photoHtml}
  `;

  document.getElementById("dTicket").value = item.ticketNumber;
  document.getElementById("dStatus").value = item.status;
  document.getElementById("dResponse").value = item.response || "";
  dialog.showModal();
}

function statusBadge(status) {
  const map = {
    Baru: "badge new",
    Diproses: "badge processing",
    Selesai: "badge done",
    Ditolak: "badge rejected"
  };
  return `<span class=\"${map[status] || "badge new"}\">${escapeHtml(status)}</span>`;
}

function toast(message, type = "info") {
  const stack = document.getElementById("toastStack");
  const el = document.createElement("div");
  el.className = `toast ${type}`;
  el.innerHTML = `<span>${escapeHtml(message)}</span><button type=\"button\">x</button>`;
  el.querySelector("button").addEventListener("click", () => el.remove());
  stack.appendChild(el);
  setTimeout(() => el.remove(), 4200);
}

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/\"/g, "&quot;")
    .replace(/'/g, "&#039;");
}
