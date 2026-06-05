import { createComplaintAPI, trackComplaintAPI, subscribe } from "./shared-store.js";

// Halaman publik tidak lagi memuat seluruh pengaduan demi privasi

const faq = [
  {
    q: "Apa fungsi halaman pelapor?",
    a: "Halaman ini dipakai untuk membuat tiket pengaduan dan memantau status tindak lanjut dari admin desk."
  },
  {
    q: "Bagaimana melacak pengaduan?",
    a: "Masukkan nomor tiket atau NISN pada kolom lacak. Sistem menampilkan status terbaru dan timeline." 
  },
  {
    q: "Apakah bisa anonim?",
    a: "Bisa. Centang opsi anonim saat membuat laporan."
  }
];

const form = document.getElementById("complaintForm");
const btnTrack = document.getElementById("btnTrack");
const result = document.getElementById("trackResult");
const faqList = document.getElementById("faqList");
const photoPreview = document.getElementById("photoPreview");
const attachmentInput = document.getElementById("attachment");

faqList.innerHTML = faq
  .map((item) => `<details class="faq-item"><summary>${escapeHtml(item.q)}</summary><p>${escapeHtml(item.a)}</p></details>`)
  .join("");

// Live preview foto saat file dipilih
attachmentInput.addEventListener("change", () => {
  const file = attachmentInput.files[0];
  if (!file) {
    photoPreview.style.display = "none";
    return;
  }
  if (file.size > 1048576) {
    toast("Ukuran file melebihi 1MB, pilih foto yang lebih kecil.", "error");
    attachmentInput.value = "";
    photoPreview.style.display = "none";
    return;
  }
  const reader = new FileReader();
  reader.onload = (e) => {
    photoPreview.src = e.target.result;
    photoPreview.style.display = "block";
  };
  reader.readAsDataURL(file);
});

form.addEventListener("submit", async (event) => {
  event.preventDefault();

  const data = {
    name: value("name"),
    email: value("email"),
    phone: value("phone"),
    nisn: value("nisn"),
    ppdbPath: value("path"),
    district: value("district"),
    targetSchool: value("school"),
    category: value("category"),
    urgency: value("urgency"),
    description: value("description"),
    isAnonymous: document.getElementById("anonymous").checked
  };

  const err = validate(data);
  if (err) {
    toast(err, "error");
    return;
  }

  const fileInput = document.getElementById("attachment");
  const file = fileInput.files[0];

  const handleSuccess = (created) => {
    form.reset();
    photoPreview.style.display = "none";
    toast(`Pengaduan berhasil dikirim. Nomor tiket: ${created.ticketNumber}`, "success");
  };

  const handleError = (error) => {
    toast("Gagal menyimpan data. Storage mungkin penuh.", "error");
    console.error(error);
  };

  if (file) {
    // Validasi ukuran file maks 1MB
    if (file.size > 1048576) {
      toast("Ukuran file tidak boleh melebihi 1MB.", "error");
      return;
    }

    const reader = new FileReader();
    reader.onload = (e) => {
      const img = new Image();
      img.onload = async () => {
        const canvas = document.createElement("canvas");
        const ctx = canvas.getContext("2d");
        const MAX_WIDTH = 800;
        const MAX_HEIGHT = 800;
        let width = img.width;
        let height = img.height;

        if (width > height) {
          if (width > MAX_WIDTH) {
            height *= MAX_WIDTH / width;
            width = MAX_WIDTH;
          }
        } else {
          if (height > MAX_HEIGHT) {
            width *= MAX_HEIGHT / height;
            height = MAX_HEIGHT;
          }
        }

        canvas.width = width;
        canvas.height = height;
        ctx.drawImage(img, 0, 0, width, height);
        
        data.photoBase64 = canvas.toDataURL("image/webp", 0.7);
        data.photoName = file.name;
        
        
        try {
          const created = await createComplaintAPI(data);
          handleSuccess(created);
        } catch (error) {
          handleError(error);
        }
      };
      img.onerror = () => {
        toast("Gagal memproses foto. Pastikan file valid.", "error");
      };
      img.src = e.target.result;
    };
    reader.onerror = () => {
      toast("Gagal membaca file foto. Coba lagi.", "error");
    };
    reader.readAsDataURL(file);
  } else {
    try {
      const created = await createComplaintAPI(data);
      handleSuccess(created);
    } catch (error) {
      handleError(error);
    }
  }
});

let currentTrackedItem = null;

btnTrack.addEventListener("click", async () => {
  const query = value("trackTicket") || value("trackNisn");

  if (!query) {
    toast("Masukkan nomor tiket atau NISN.", "error");
    return;
  }

  try {
    result.innerHTML = "<p>Mencari data...</p>";
    const items = await trackComplaintAPI(query);
    if (items && items.length > 0) {
      currentTrackedItem = items[0];
      result.innerHTML = renderTracking(currentTrackedItem);
    } else {
      result.innerHTML = "<div class=\"alert alert-danger\">Data pengaduan tidak ditemukan.</div>";
    }
  } catch (err) {
    result.innerHTML = "<div class=\"alert alert-danger\">" + err.message + "</div>";
  }
});

subscribe(async (event) => {
  if (event.type === "status-updated") {
    if (currentTrackedItem && currentTrackedItem.ticketNumber === event.payload.ticketNumber) {
      try {
        const items = await trackComplaintAPI(currentTrackedItem.ticketNumber);
        if (items && items.length > 0) {
          currentTrackedItem = items[0];
          result.innerHTML = renderTracking(currentTrackedItem);
          toast(`Status tiket ${currentTrackedItem.ticketNumber} diperbarui menjadi ${currentTrackedItem.status}.`, "info");
        }
      } catch (e) {
        console.error(e);
      }
    }
  }
});

function renderTracking(item) {
  const responseHtml = item.response 
    ? `
      <div class="track-response">
        <h5>Tanggapan Admin</h5>
        <p>${escapeHtml(item.response)}</p>
      </div>` 
    : '';

  const photoHtml = item.photoBase64
    ? `
      <div class="track-photo">
        <h5>Foto Bukti</h5>
        <img src="${item.photoBase64}" alt="Foto bukti: ${escapeHtml(item.photoName || 'lampiran')}" class="track-photo-img" />
        <p class="track-photo-name">${escapeHtml(item.photoName || '')}</p>
      </div>`
    : '';

  const timelineHtml = item.timeline.length > 0 
    ? `
      <div class="track-timeline">
        <h5>Riwayat Status</h5>
        <div class="timeline">
          ${item.timeline.map((t) => `
            <div class="timeline-item">
              <div class="timeline-dot"></div>
              <div class="timeline-content">
                <p><strong>${escapeHtml(t.status)}</strong> - ${escapeHtml(t.note)}</p>
                <small>${new Date(t.date).toLocaleString("id-ID", { dateStyle: 'full', timeStyle: 'short' })}</small>
              </div>
            </div>
          `).join("")}
        </div>
      </div>`
    : '';

  return `
    <article class="track-card">
      <header class="track-head">
        <div>
          <p class="eyebrow">Status Pengaduan</p>
          <h3>${escapeHtml(item.ticketNumber)}</h3>
        </div>
        ${statusBadge(item.status)}
      </header>
      <div class="track-body">
        <div class="track-grid">
          <div><span>Pelapor:</span><strong>${item.isAnonymous ? "Anonim" : escapeHtml(item.name)}</strong></div>
          <div><span>Kategori:</span><strong>${escapeHtml(item.category)}</strong></div>
          <div><span>Urgensi:</span><strong>${escapeHtml(item.urgency)}</strong></div>
          <div><span>Tanggal Lapor:</span><strong>${new Date(item.createdAt).toLocaleString("id-ID", { dateStyle: 'full', timeStyle: 'short' })}</strong></div>
        </div>
        <div class="track-description">
          <h5>Isi Pengaduan</h5>
          <p>${escapeHtml(item.description)}</p>
        </div>
        ${photoHtml}
        ${responseHtml}
        ${timelineHtml}
      </div>
    </article>
  `;
}

function validate(data) {
  for (const [key, valueData] of Object.entries(data)) {
    if (key !== "isAnonymous" && !String(valueData || "").trim()) {
      return "Semua kolom wajib diisi.";
    }
  }

  if (!/^\d{10}$/.test(data.nisn)) return "NISN harus 10 digit angka.";
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.email)) return "Format email tidak valid.";
  if (!/^\d{10,15}$/.test(data.phone.replace(/\D/g, ""))) return "Nomor telepon harus 10-15 digit.";

  return null;
}

function value(id) {
  return document.getElementById(id).value.trim();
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
  setTimeout(() => el.remove(), 4500);
}

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/\"/g, "&quot;")
    .replace(/'/g, "&#039;");
}
